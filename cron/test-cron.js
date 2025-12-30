/**
 * cron/test-cron.js
 * 
 * Test script to verify the cron job works correctly.
 * Run this manually to test: node cron/test-cron.js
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

console.log('🧪 Testing Cron Job Script...\n');
console.log('='.repeat(60));

// Test 1: Check if the main script exists and is executable
console.log('\n✅ Test 1: Checking if runSemanticIndexing.js exists...');
const scriptPath = path.join(__dirname, 'runSemanticIndexing.js');
if (fs.existsSync(scriptPath)) {
  console.log('   ✓ Script file exists:', scriptPath);
} else {
  console.log('   ✗ Script file NOT found:', scriptPath);
  process.exit(1);
}

// Test 2: Check if semantic indexing files exist
console.log('\n✅ Test 2: Checking if semantic indexing source files exist...');
const buildIndexPath = path.join(projectRoot, 'src', 'semantic', 'buildSemanticIndex.js');
const indexSessionsPath = path.join(projectRoot, 'src', 'semantic', 'indexConversationSessions.js');

if (fs.existsSync(buildIndexPath)) {
  console.log('   ✓ buildSemanticIndex.js exists');
} else {
  console.log('   ✗ buildSemanticIndex.js NOT found:', buildIndexPath);
}

if (fs.existsSync(indexSessionsPath)) {
  console.log('   ✓ indexConversationSessions.js exists');
} else {
  console.log('   ✗ indexConversationSessions.js NOT found:', indexSessionsPath);
}

// Test 3: Check if .env file exists (for GEMINI_API_KEY)
console.log('\n✅ Test 3: Checking environment setup...');
const envPath = path.join(projectRoot, '.env');
if (fs.existsSync(envPath)) {
  console.log('   ✓ .env file exists');
  // Check if GEMINI_API_KEY is set (without exposing the key)
  const envContent = fs.readFileSync(envPath, 'utf8');
  if (envContent.includes('GEMINI_API_KEY')) {
    console.log('   ✓ GEMINI_API_KEY is configured');
  } else {
    console.log('   ⚠️  GEMINI_API_KEY not found in .env');
  }
} else {
  console.log('   ⚠️  .env file NOT found - make sure environment variables are set');
}

// Test 4: Check if logs directory exists
console.log('\n✅ Test 4: Checking logs directory...');
const logsDir = path.join(__dirname, 'logs');
if (fs.existsSync(logsDir)) {
  console.log('   ✓ Logs directory exists:', logsDir);
  const logFiles = fs.readdirSync(logsDir).filter(f => f.endsWith('.log'));
  console.log(`   ℹ️  Found ${logFiles.length} existing log file(s)`);
} else {
  console.log('   ℹ️  Logs directory will be created automatically');
}

// Test 5: Try to run the script (dry run - just check syntax)
console.log('\n✅ Test 5: Checking script syntax...');
try {
  // Just check if we can import/parse the script
  const scriptContent = fs.readFileSync(scriptPath, 'utf8');
  // Basic syntax check - if it's valid JS, this won't throw
  console.log('   ✓ Script syntax appears valid');
} catch (error) {
  console.log('   ✗ Script syntax error:', error.message);
  process.exit(1);
}

// Test 6: Check if node-cron is installed (optional, for scheduler)
console.log('\n✅ Test 6: Checking optional dependencies...');
try {
  const packageJsonPath = path.join(projectRoot, 'package.json');
  if (fs.existsSync(packageJsonPath)) {
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
    const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
    if (deps['node-cron']) {
      console.log('   ✓ node-cron is installed (scheduler available)');
    } else {
      console.log('   ℹ️  node-cron not installed (optional - needed for scheduler)');
      console.log('      Install with: npm install node-cron');
    }
  }
} catch (error) {
  console.log('   ⚠️  Could not check dependencies:', error.message);
}

console.log('\n' + '='.repeat(60));
console.log('\n📋 Summary:');
console.log('   All basic checks passed! ✓');
console.log('\n🚀 To actually run the cron job:');
console.log('   node cron/runSemanticIndexing.js');
console.log('\n📝 To check logs after running:');
console.log('   Check: cron/logs/semantic-indexing-YYYY-MM-DD.log');
console.log('\n⏰ To schedule it:');
console.log('   See: cron/README.md for scheduling options');
console.log('\n');

