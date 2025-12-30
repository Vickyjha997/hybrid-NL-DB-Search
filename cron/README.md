# Semantic Indexing Cron Jobs

This folder contains cron job scripts for running semantic indexing tasks.

## Files

- `runSemanticIndexing.js` - Main cron script that runs both semantic indexing tasks
- `semanticIndexingScheduler.js` - Optional scheduler using node-cron (can be imported in server.js)
- `logs/` - Directory for log files (created automatically)

## What It Does

The `runSemanticIndexing.js` script executes:
1. **buildSemanticIndex.js** - Indexes all database entities (Programs, Cohorts, Faculty, etc.)
2. **indexConversationSessions.js** - Indexes conversation sessions for semantic search

## Scheduling Options

### Option 1: Using node-cron Scheduler (Recommended for Node.js Apps)

**Method A: Use the provided scheduler (Easiest)**

1. Install node-cron:
```bash
npm install node-cron
```

2. Uncomment the scheduler import in `server.js`:
```javascript
import { startSemanticIndexingScheduler } from "./cron/semanticIndexingScheduler.js";
// ... other code ...
startSemanticIndexingScheduler();
```

**Method B: Manual setup**

Add this to your `server.js`:

```javascript
import cron from 'node-cron';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

// Run at 5 AM IST (23:30 UTC previous day)
// IST is UTC+5:30, so 5 AM IST = 23:30 UTC previous day
cron.schedule('30 23 * * *', async () => {
  console.log('Running semantic indexing cron job...');
  try {
    await execAsync('node cron/runSemanticIndexing.js');
    console.log('Semantic indexing cron job completed successfully');
  } catch (error) {
    console.error('Semantic indexing cron job failed:', error);
  }
});
```

**Install node-cron:**
```bash
npm install node-cron
```

### Option 2: Using System Cron (Linux/Mac)

1. Open crontab:
```bash
crontab -e
```

2. Add this line (adjust the path to your project):
```cron
# Run at 5 AM IST (23:30 UTC previous day)
30 23 * * * cd /path/to/my-hybrid-backend && /usr/bin/node cron/runSemanticIndexing.js >> cron/logs/semantic-indexing.log 2>&1
```

**Note:** Make sure to:
- Replace `/path/to/my-hybrid-backend` with your actual project path
- Replace `/usr/bin/node` with the actual path to your Node.js executable (find it with `which node`)
- Ensure the cron user has permissions to write to the logs directory

### Option 3: Using Windows Task Scheduler

1. Open Task Scheduler
2. Create a new task
3. Set trigger: Daily at 5:00 AM (IST timezone)
4. Set action: Start a program
   - Program: `node`
   - Arguments: `cron/runSemanticIndexing.js`
   - Start in: `D:\PROJECTS\GEMINI\my-hybrid-backend` (your project path)

## Timezone Notes

- **IST (Indian Standard Time)** = UTC+5:30
- **5 AM IST** = **23:30 UTC** (previous day)
- If your server is in a different timezone, adjust the cron schedule accordingly

## Logs

Logs are automatically saved to:
- `cron/logs/semantic-indexing-YYYY-MM-DD.log`

Each execution creates a new log file with the date, making it easy to track daily runs.

## Testing the Cron Job

### Quick Test (Recommended)

1. **Run the test script first** to verify setup:
```bash
node cron/test-cron.js
```
This will check:
- Script files exist
- Source files exist
- Environment variables are set
- Logs directory is ready

2. **Run the cron job manually** to test execution:
```bash
node cron/runSemanticIndexing.js
```

3. **Check the logs** after running:
```bash
# Windows PowerShell
Get-Content cron\logs\semantic-indexing-*.log -Tail 50

# Or open the log file directly
# Look for: cron/logs/semantic-indexing-YYYY-MM-DD.log
```

### What to Look For

**Success indicators:**
- ✅ "Starting: buildSemanticIndex" message
- ✅ "Completed: buildSemanticIndex" message
- ✅ "Starting: indexConversationSessions" message
- ✅ "Completed: indexConversationSessions" message
- ✅ "Execution Summary" showing "Successful: 2 | Failed: 0"

**Failure indicators:**
- ❌ Error messages about missing files
- ❌ Database connection errors
- ❌ API key errors (GEMINI_API_KEY)
- ❌ "Failed: [script name]" in summary

### Testing the Scheduler (if using node-cron)

1. **Install node-cron** (if not already installed):
```bash
npm install node-cron
```

2. **Enable the scheduler in server.js**:
```javascript
import { startSemanticIndexingScheduler } from "./cron/semanticIndexingScheduler.js";
startSemanticIndexingScheduler();
```

3. **Start your server**:
```bash
npm run dev
```

4. **Check console output** for:
```
📅 Scheduling semantic indexing cron job...
   Schedule: 30 23 * * * (UTC) = 5:00 AM IST daily
✅ Semantic indexing scheduler started
```

5. **To test immediately** (without waiting for 5 AM), you can temporarily change the schedule in `semanticIndexingScheduler.js`:
```javascript
// Change from: const CRON_SCHEDULE = '30 23 * * *';
// To test every minute: const CRON_SCHEDULE = '* * * * *';
// Remember to change it back!
```

## Manual Execution

You can also run the script manually anytime:

```bash
node cron/runSemanticIndexing.js
```

## Monitoring

Check the log files to monitor:
- Success/failure of each indexing task
- Execution time
- Any errors or warnings
- Summary statistics

## Troubleshooting

1. **Permission errors**: Ensure the cron user has read/write permissions
2. **Node path issues**: Use absolute paths in cron jobs
3. **Environment variables**: Ensure `.env` file is accessible and `GEMINI_API_KEY` is set
4. **Database connection**: Ensure database is accessible from the cron execution context

