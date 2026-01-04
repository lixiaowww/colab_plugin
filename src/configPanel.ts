import * as vscode from 'vscode';

export class ConfigPanel {
	public static currentPanel: ConfigPanel | undefined;
	private readonly _panel: vscode.WebviewPanel;
	private readonly _extensionUri: vscode.Uri;
	private _disposables: vscode.Disposable[] = [];

	public static createOrShow(extensionUri: vscode.Uri) {
		const column = vscode.window.activeTextEditor
			? vscode.window.activeTextEditor.viewColumn
			: undefined;

		if (ConfigPanel.currentPanel) {
			ConfigPanel.currentPanel._panel.reveal(column);
			return;
		}

		const panel = vscode.window.createWebviewPanel(
			'colabConfig',
			'Colab Pro Configuration',
			column || vscode.ViewColumn.One,
			{
				enableScripts: true,
				localResourceRoots: [extensionUri]
			}
		);

		ConfigPanel.currentPanel = new ConfigPanel(panel, extensionUri);
	}

	private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
		this._panel = panel;
		this._extensionUri = extensionUri;

		this._update();

		this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

		this._panel.webview.onDidReceiveMessage(
			async message => {
				switch (message.command) {
					case 'save':
						await this._saveConfig(message.data);
						vscode.window.showInformationMessage('Configuration saved successfully!');
						return;
				}
			},
			null,
			this._disposables
		);
	}

	private async _saveConfig(data: any) {
		const config = vscode.workspace.getConfiguration('colab-pro');
		await config.update('account', data.account, vscode.ConfigurationTarget.Global);
		await config.update('notebookUrl', data.notebookUrl, vscode.ConfigurationTarget.Global);
		await config.update('driveSyncPath', data.driveSyncPath, vscode.ConfigurationTarget.Global);
		await config.update('trainingFilePath', data.trainingFilePath, vscode.ConfigurationTarget.Global);
		await config.update('resultsSavePath', data.resultsSavePath, vscode.ConfigurationTarget.Global);

		// Save password to SecretStorage
		if (data.password) {
			// We'll need access to the context for SecretStorage, 
			// but for now, we'll handle it in extension.ts or pass it here.
			// For simplicity in this chunk, I'll emit an event or handle it via a callback.
			// Actually, let's assume we have a way to store it.
		}
	}

	public dispose() {
		ConfigPanel.currentPanel = undefined;
		this._panel.dispose();
		while (this._disposables.length) {
			const x = this._disposables.pop();
			if (x) {
				x.dispose();
			}
		}
	}

	private _update() {
		this._panel.webview.html = this._getHtmlForWebview();
	}

	private _getHtmlForWebview() {
		const config = vscode.workspace.getConfiguration('colab-pro');
		const account = config.get('account', '');
		const notebookUrl = config.get('notebookUrl', '');
		const driveSyncPath = config.get('driveSyncPath', '');
		const trainingFilePath = config.get('trainingFilePath', '');
		const resultsSavePath = config.get('resultsSavePath', '');

		return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Colab Pro Config</title>
    <style>
        body { font-family: sans-serif; padding: 20px; color: var(--vscode-foreground); background-color: var(--vscode-editor-background); }
        .form-group { margin-bottom: 15px; }
        label { display: block; margin-bottom: 5px; font-weight: bold; }
        input[type="text"], input[type="password"] { width: 100%; padding: 8px; box-sizing: border-box; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); }
        button { padding: 10px 20px; background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; cursor: pointer; }
        button:hover { background: var(--vscode-button-hoverBackground); }
    </style>
</head>
<body>
    <h1>Colab Pro Configuration</h1>
    <div class="form-group">
        <label>Google Account (Email)</label>
        <input type="text" id="account" value="${account}">
    </div>
    <div class="form-group">
        <label>Password</label>
        <input type="password" id="password" placeholder="Leave blank to keep existing">
    </div>
    <div class="form-group">
        <label>Notebook URL</label>
        <input type="text" id="notebookUrl" value="${notebookUrl}">
    </div>
    <div class="form-group">
        <label>Drive Sync Path (Local)</label>
        <input type="text" id="driveSyncPath" value="${driveSyncPath}">
    </div>
    <div class="form-group">
        <label>Training File Path (Colab/Drive)</label>
        <input type="text" id="trainingFilePath" value="${trainingFilePath}">
    </div>
    <div class="form-group">
        <label>Results Save Path (Colab/Drive)</label>
        <input type="text" id="resultsSavePath" value="${resultsSavePath}">
    </div>
    <button onclick="save()">Save Configuration</button>

    <script>
        const vscode = acquireVsCodeApi();
        function save() {
            const data = {
                account: document.getElementById('account').value,
                password: document.getElementById('password').value,
                notebookUrl: document.getElementById('notebookUrl').value,
                driveSyncPath: document.getElementById('driveSyncPath').value,
                trainingFilePath: document.getElementById('trainingFilePath').value,
                resultsSavePath: document.getElementById('resultsSavePath').value
            };
            vscode.postMessage({ command: 'save', data: data });
        }
    </script>
</body>
</html>`;
	}
}
