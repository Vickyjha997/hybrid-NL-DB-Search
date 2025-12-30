/**
 * cron/semanticIndexingScheduler.js
 * 
 * Scheduler for semantic indexing cron jobs using node-cron.
 * 
 * To use this, import it in your server.js:
 * 
 *   import { startSemanticIndexingScheduler } from './cron/semanticIndexingScheduler.js';
 *   await startSemanticIndexingScheduler();
 * 
 * This will automatically schedule the semantic indexing to run at 5 AM IST daily.
 * 
 * Requirements:
 *   npm install node-cron
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import { fileURLToPath } from 'url';

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

// IST is UTC+5:30, so 5 AM IST = 23:30 UTC previous day
// Cron format: minute hour day month day-of-week
// '30 23 * * *' means: 23:30 UTC every day (which is 5:00 AM IST)
const CRON_SCHEDULE = '30 23 * * *';

let isScheduled = false;
let cron = null;

// Try to import node-cron
try {
  const cronModule = await import('node-cron');
  cron = cronModule.default;
} catch (error) {
  // node-cron not installed - will be handled in startSemanticIndexingScheduler
}

export function startSemanticIndexingScheduler() {
  if (!cron) {
    console.error('❌ Cannot start scheduler: node-cron is not installed');
    console.error('   Install it with: npm install node-cron');
    console.error('   Or use system cron instead (see cron/README.md)');
    return;
  }

  if (isScheduled) {
    console.log('⚠️  Semantic indexing scheduler is already running');
    return;
  }

  console.log('📅 Scheduling semantic indexing cron job...');
  console.log(`   Schedule: ${CRON_SCHEDULE} (UTC) = 5:00 AM IST daily`);
  console.log(`   Script: cron/runSemanticIndexing.js`);

  cron.schedule(CRON_SCHEDULE, async () => {
    console.log('\n🕐 [CRON] Running semantic indexing cron job...');
    const scriptPath = path.join(__dirname, 'runSemanticIndexing.js');
    
    try {
      const { stdout, stderr } = await execAsync(`node "${scriptPath}"`, {
        cwd: projectRoot,
        maxBuffer: 10 * 1024 * 1024 // 10MB buffer
      });
      
      if (stdout) {
        console.log(stdout);
      }
      if (stderr) {
        console.error('⚠️  [CRON] Warnings:', stderr);
      }
      
      console.log('✅ [CRON] Semantic indexing cron job completed successfully');
    } catch (error) {
      console.error('❌ [CRON] Semantic indexing cron job failed:', error.message);
      if (error.stdout) console.log('Stdout:', error.stdout);
      if (error.stderr) console.error('Stderr:', error.stderr);
    }
  });

  isScheduled = true;
  console.log('✅ Semantic indexing scheduler started');
}

// Auto-start if this file is run directly (for testing)
if (import.meta.url === `file://${process.argv[1]}`) {
  startSemanticIndexingScheduler();
  if (cron) {
    console.log('🔄 Scheduler is running. Press Ctrl+C to stop.');
  }
}
