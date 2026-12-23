const { Pool } = require('pg');

const pool = new Pool({
  host: '152.234.214.123',
  port: 5432,
  database: 'primakovapp',
  user: 'primakov',
  password: process.env.DB_PASSWORD || 'primakov'
});

pool.on("error", (error) => {
  console.error("Database connection error:", error.code || error.name);
  process.exitCode = 1;
});

async function addUserIdColumn() {
  try {
    console.log('🔄 Adding user_id column to schedules table...\n');

    // Add user_id column
    await pool.query(`
      ALTER TABLE schedules
      ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
    `);

    console.log('✓ user_id column added');

    // Copy data from group_id to user_id (if group_id contains user IDs)
    await pool.query(`
      UPDATE schedules
      SET user_id = group_id::uuid
      WHERE user_id IS NULL AND group_id IS NOT NULL;
    `);

    console.log('✓ Existing data migrated');

    // Create index
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_schedules_user_id_date ON schedules(user_id, date);
    `);

    console.log('✓ Index created');

    console.log('\n✅ Migration completed successfully!\n');
  } finally {
    await pool.end();
  }
}

addUserIdColumn().catch((error) => {
  // Только код: в тексте и detail ошибки pg бывают ПДн (BE-247)
  console.error('❌ Error:', error.code || error.name);
  process.exitCode = 1;
});
