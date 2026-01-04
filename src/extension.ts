import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { spawn, ChildProcess } from 'child_process';
import { ConfigPanel } from './configPanel';

let statusBarItem: vscode.StatusBarItem;
let pythonProcess: ChildProcess | null = null;

export function activate(context: vscode.ExtensionContext) {
	console.log('Colab Pro is now active!');

	// 1. Register "Run" Command
	let runCommand = vscode.commands.registerCommand('colab-pro.run', () => {
		runColabAutomation();
	});

	// 2. Register "Stop" Command
	let stopCommand = vscode.commands.registerCommand('colab-pro.stop', () => {
		stopColabAutomation();
	});

	// 3. Register "Open Config" Command
	let openConfigCommand = vscode.commands.registerCommand('colab-pro.openConfig', () => {
		ConfigPanel.createOrShow(context.extensionUri);
	});

	// 4. Initialize Status Bar
	statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
	statusBarItem.command = 'colab-pro.run';
	context.subscriptions.push(statusBarItem);
	updateStatusBar('Colab: Ready');

	context.subscriptions.push(runCommand, stopCommand, openConfigCommand);

	// 4. Start Monitoring status.json
	startStatusMonitoring();
}

function updateStatusBar(text: string) {
	statusBarItem.text = `$(rocket) ${text}`;
	statusBarItem.show();
}

function runColabAutomation() {
	const config = vscode.workspace.getConfiguration('colab-pro');
	const notebookUrl = config.get<string>('notebookUrl');
	const drivePath = config.get<string>('driveSyncPath');
	const account = config.get<string>('account');
	const trainingFilePath = config.get<string>('trainingFilePath');
	const resultsSavePath = config.get<string>('resultsSavePath');

	if (!notebookUrl || !drivePath) {
		vscode.window.showErrorMessage('Please configure Notebook URL and Drive Sync Path in settings.');
		return;
	}

	vscode.window.showInformationMessage('Starting Colab Pro Automation...');
	updateStatusBar('Colab: Initializing...');

	// Create trigger file
	const triggerFile = path.join(drivePath, 'trigger.txt');
	fs.writeFileSync(triggerFile, 'START');

	// Launch the background engine if not already running
	if (!pythonProcess) {
		const enginePath = path.join(__dirname, '..', 'engine', 'colab_engine.py');
		// We'll pass the new arguments to the engine
		const args = [enginePath, notebookUrl, drivePath];
		if (account) args.push('--account', account);
		if (trainingFilePath) args.push('--training_file', trainingFilePath);
		if (resultsSavePath) args.push('--results_path', resultsSavePath);

		pythonProcess = spawn('python3', args);

		pythonProcess.stdout?.on('data', (data) => {
			console.log(`Engine: ${data}`);
		});

		pythonProcess.stderr?.on('data', (data) => {
			console.error(`Engine Error: ${data}`);
		});
	}
}

function stopColabAutomation() {
	if (pythonProcess) {
		pythonProcess.kill();
		pythonProcess = null;
		updateStatusBar('Colab: Stopped');
		vscode.window.showInformationMessage('Colab Automation stopped.');
	}
}

function startStatusMonitoring() {
	const config = vscode.workspace.getConfiguration('colab-pro');
	const drivePath = config.get<string>('driveSyncPath');

	if (drivePath) {
		const statusFile = path.join(drivePath, 'status.json');
		fs.watchFile(statusFile, (curr, prev) => {
			try {
				const statusData = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
				updateStatusBar(`Colab: ${statusData.status}`);
			} catch (e) {
				console.error('Error reading status.json', e);
			}
		});
	}
}

export function deactivate() {
	stopColabAutomation();
}
