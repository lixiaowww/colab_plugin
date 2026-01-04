import asyncio
from playwright.async_api import async_playwright
import json
import os
import argparse

class ColabAutomator:
    def __init__(self, notebook_url, drive_path=None, gpu_priority=["A100", "V100", "T4"], 
                 account=None, password=None, training_file=None, results_path=None):
        self.notebook_url = notebook_url
        self.drive_path = drive_path
        self.gpu_priority = gpu_priority
        self.account = account
        self.password = password
        self.training_file = training_file
        self.results_path = results_path
        self.browser = None
        self.context = None
        self.page = None
        self._update_status("INITIALIZING")

    def _update_status(self, status):
        """Write status to status.json in drive_path if provided."""
        print(f"Status Update: {status}")
        if self.drive_path:
            try:
                status_file = os.path.join(self.drive_path, 'status.json')
                with open(status_file, 'w') as f:
                    json.dump({"status": status}, f)
            except Exception as e:
                print(f"Failed to update status file: {e}")

    async def setup(self, user_data_dir="./user_data"):
        """Initialize browser with persistent context to maintain login."""
        self.pw = await async_playwright().start()
        self.context = await self.pw.chromium.launch_persistent_context(
            user_data_dir=user_data_dir,
            headless=False, # Keep False to allow manual verification
            args=["--disable-blink-features=AutomationControlled"]
        )
        self.page = await self.context.new_page()

    async def login(self):
        """Automated login with fallback to manual verification."""
        if not self.account:
            print("No account provided. Skipping automated login.")
            return True

        self._update_status("LOGGING_IN")
        print(f"Attempting login for {self.account}...")
        await self.page.goto("https://accounts.google.com/")
        
        try:
            # Check if already logged in
            if "ServiceLogin" not in self.page.url:
                print("Already logged in or redirected.")
                return True

            await self.page.fill('input[type="email"]', self.account)
            await self.page.click('#identifierNext')
            await self.page.wait_for_timeout(2000)

            if self.password:
                await self.page.fill('input[type="password"]', self.password)
                await self.page.click('#passwordNext')
                await self.page.wait_for_timeout(5000)

            # Check for bot detection or 2FA
            if "challenge" in self.page.url or "denied" in self.page.url:
                print("Automated login blocked or 2FA required. Please complete manually in the browser.")
                self._update_status("MANUAL_VERIFICATION_REQUIRED")
                # Wait for user to complete login
                while "accounts.google.com" in self.page.url:
                    await asyncio.sleep(2)
            
            print("Login successful or manual verification completed.")
            return True
        except Exception as e:
            print(f"Login error: {e}. Falling back to manual verification.")
            self._update_status("MANUAL_VERIFICATION_REQUIRED")
            return False

    async def select_gpu(self):
        """Deterministic GPU selection logic."""
        self._update_status("SELECTING_GPU")
        print(f"Navigating to {self.notebook_url}...")
        await self.page.goto(self.notebook_url)
        
        # Wait for page to load
        try:
            await self.page.wait_for_selector("#runtime-menu-button", timeout=30000)
        except:
            print("Timeout waiting for Colab to load. Check if login is required.")
            self._update_status("LOGIN_REQUIRED")
            return False
            
        # Open 'Change runtime type' dialog
        await self.page.click("#runtime-menu-button")
        await self.page.click("text=Change runtime type")
        await self.page.wait_for_selector("select.accelerator-selector")

        for gpu in self.gpu_priority:
            try:
                print(f"Attempting to select GPU: {gpu}")
                await self.page.select_option("select.accelerator-selector", label=gpu)
                await self.page.click("text=Save")
                
                # Check for 'Resource limit' or 'Unavailable' messages
                await asyncio.sleep(2) # Wait for potential dialogs
                if await self.page.is_visible("text=Resource limit") or \
                   await self.page.is_visible("text=not available"):
                    print(f"GPU {gpu} is unavailable. Retrying next tier...")
                    await self.page.click("text=Cancel") # Close error if any
                    # Re-open dialog for next attempt
                    await self.page.click("#runtime-menu-button")
                    await self.page.click("text=Change runtime type")
                    continue
                
                print(f"Successfully assigned GPU: {gpu}")
                return True
            except Exception as e:
                print(f"Error selecting {gpu}: {e}")
                continue
        
        self._update_status("GPU_FAILED")
        print("Failed to assign any GPU from priority list.")
        return False

    async def run_all(self):
        """Trigger 'Run All' command."""
        self._update_status("RUNNING")
        print("Triggering 'Run All'...")
        await self.page.keyboard.press("Control+F9")

    async def monitor_execution(self):
        """Monitoring and result handling."""
        print("Monitoring execution... (Press Ctrl+C to stop)")
        while True:
            # Placeholder for checking training completion and saving results
            await asyncio.sleep(10)

    async def close(self):
        if self.context:
            await self.context.close()
        if hasattr(self, 'pw'):
            await self.pw.stop()

async def main():
    parser = argparse.ArgumentParser(description="Colab Pro Automation Engine")
    parser.add_argument("notebook_url", help="URL of the Colab notebook")
    parser.add_argument("drive_path", help="Local path to Google Drive sync folder")
    parser.add_argument("--account", help="Google account email")
    parser.add_argument("--password", help="Google account password")
    parser.add_argument("--training_file", help="Path to the training file")
    parser.add_argument("--results_path", help="Path to save results")
    
    args = parser.parse_args()

    automator = ColabAutomator(
        notebook_url=args.notebook_url,
        drive_path=args.drive_path,
        account=args.account,
        password=args.password,
        training_file=args.training_file,
        results_path=args.results_path
    )
    
    try:
        await automator.setup()
        await automator.login()
        if await automator.select_gpu():
            await automator.run_all()
            await automator.monitor_execution()
    except Exception as e:
        automator._update_status(f"ERROR: {str(e)}")
        print(f"Engine Error: {e}")
    finally:
        await automator.close()

if __name__ == "__main__":
    asyncio.run(main())
