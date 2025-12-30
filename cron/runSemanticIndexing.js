/**
 * cron/runSemanticIndexing.js
 * 
 * Cron job script to run semantic indexing tasks at 5 AM IST.
 * 
 * This script executes:
 * 1. src/semantic/buildSemanticIndex.js - Indexes all database entities
 * 2. src/semantic/indexConversationSessions.js - Indexes conversation sessions
 * 
 * To schedule this as a cron job at 5 AM IST:
 * 
 * Option 1: Using node-cron (recommended for Node.js apps)
 * Add to your server.js or create a separate cron scheduler:
 * 
 *   import cron from 'node-cron';
 *   import { exec } from 'child_process';
 *   import { promisify } from 'util';
 *   const execAsync = promisify(exec);
 *   
 *   // Run at 5 AM IST (23:30 UTC previous day, or adjust based on your timezone)
 *   cron.schedule('30 23 * * *', async () => {
 *     console.log('Running semantic indexing cron job...');
 *     await execAsync('node cron/runSemanticIndexing.js');
 *   });
 * 
 * Option 2: Using system cron (Linux/Mac)
 * Add to crontab (crontab -e):
 * 
 *   # Run at 5 AM IST (23:30 UTC previous day)
 *   30 23 * * * cd /path/to/my-hybrid-backend && /usr/bin/node cron/runSemanticIndexing.js >> cron/logs/semantic-indexing.log 2>&1
 * 
 * Option 3: Using Windows Task Scheduler
 * Create a scheduled task that runs:
 *   node cron/runSemanticIndexing.js
 *   At 5:00 AM IST daily
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

// Ensure logs directory exists
const logsDir = path.join(__dirname, 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Log file paths
const logFile = path.join(logsDir, `semantic-indexing-${new Date().toISOString().split('T')[0]}.log`);

function log(message) {
  const timestamp = new Date().toISOString();
  const logMessage = `[${timestamp}] ${message}\n`;
  console.log(message);
  fs.appendFileSync(logFile, logMessage);
}

async function runScript(scriptPath, scriptName) {
  log(`\n${'='.repeat(60)}`);
  log(`🚀 Starting: ${scriptName}`);
  log(`${'='.repeat(60)}`);
  
  try {
    const fullPath = path.join(projectRoot, scriptPath);
    const { stdout, stderr } = await execAsync(`node "${fullPath}"`, {
      cwd: projectRoot,
      maxBuffer: 10 * 1024 * 1024 // 10MB buffer for large outputs
    });
    
    if (stdout) {
      log(stdout);
    }
    if (stderr) {
      log(`⚠️  Warnings/Errors from ${scriptName}:`);
      log(stderr);
    }
    
    log(`✅ Completed: ${scriptName}`);
    return { success: true, scriptName };
  } catch (error) {
    log(`❌ Failed: ${scriptName}`);
    log(`Error: ${error.message}`);
    if (error.stdout) log(`Stdout: ${error.stdout}`);
    if (error.stderr) log(`Stderr: ${error.stderr}`);
    return { success: false, scriptName, error: error.message };
  }
}

async function main() {
  log(`\n${'='.repeat(60)}`);
  log(`🕐 Semantic Indexing Cron Job Started`);
  log(`📅 Date: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`);
  log(`${'='.repeat(60)}\n`);

  const results = [];

  // Run buildSemanticIndex.js
  const result1 = await runScript('src/semantic/buildSemanticIndex.js', 'buildSemanticIndex');
  results.push(result1);

  // Wait a bit between scripts to avoid overwhelming the API
  await new Promise(resolve => setTimeout(resolve, 2000));

  // Run indexConversationSessions.js
  const result2 = await runScript('src/semantic/indexConversationSessions.js', 'indexConversationSessions');
  results.push(result2);

  // Summary
  log(`\n${'='.repeat(60)}`);
  log(`📊 Execution Summary`);
  log(`${'='.repeat(60)}`);
  
  const successful = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;
  
  results.forEach(result => {
    if (result.success) {
      log(`✅ ${result.scriptName}: SUCCESS`);
    } else {
      log(`❌ ${result.scriptName}: FAILED - ${result.error}`);
    }
  });
  
  log(`\nTotal: ${results.length} | Successful: ${successful} | Failed: ${failed}`);
  log(`\n🕐 Semantic Indexing Cron Job Completed`);
  log(`📝 Log file: ${logFile}`);
  log(`${'='.repeat(60)}\n`);

  // Exit with error code if any script failed
  if (failed > 0) {
    process.exit(1);
  }
}

// Run the main function
main().catch(error => {
  log(`\n❌ Fatal error in cron job: ${error.message}`);
  log(`Stack: ${error.stack}`);
  process.exit(1);
});

