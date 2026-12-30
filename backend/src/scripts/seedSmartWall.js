import dotenv from 'dotenv';
import { sequelize } from '../config/sequelize.js';
import { seedSmartWallDemoData } from './seedSmartWallData.js';

dotenv.config();

async function main() {
  await sequelize.authenticate();
  const summary = await seedSmartWallDemoData({ onlyIfEmptyOrgs: false });
  console.log('===============================================================');
  console.log('✅ Techfab SmartWall Seed Completed Successfully');
  console.log(JSON.stringify(summary, null, 2));
  console.log('   Demo logins (password: demo123):');
  console.log('     - orgadmin / demo123 (ORG_ADMIN)');
  console.log('     - designer / demo123 (PROJECT_MANAGER)');
  console.log('     - reviewer / demo123 (SITE_ADMIN)');
  console.log('   Root admin: superadmin / superadmin123');
  console.log('===============================================================');
  await sequelize.close();
}

main().catch(async (err) => {
  console.error('❌ SmartWall seed failed:', err);
  await sequelize.close().catch(() => {});
  process.exit(1);
});
