import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

// NEVER do this in prod - this is just for fun testing
// Generate a new wallet for testing
const testPrivateKey = generatePrivateKey();
const testAccount = privateKeyToAccount(testPrivateKey);

console.log('='.repeat(60));
console.log('NEW TEST WALLET GENERATED');
console.log('='.repeat(60));
console.log(`Address: ${testAccount.address}`);
console.log(`Private Key: ${testPrivateKey}`);
console.log('='.repeat(60));
console.log('⚠️  WARNING: Private key stored in plain text - NEVER do this in production!');
console.log('='.repeat(60));

