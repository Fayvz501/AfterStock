require('dotenv').config();
const { initSchema, closePool } = require('../db');
const { seedDatabase } = require('../seed');

async function main() {
  await initSchema();
  await seedDatabase();
  console.log('Database initialized.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closePool);
