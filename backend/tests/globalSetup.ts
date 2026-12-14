import mysql from 'mysql2/promise';

export default async function globalSetup(): Promise<void> {
  const database = process.env.DB_NAME ?? 'ems_test';
  if (!database.endsWith('_test')) {
    throw new Error(`Refusing to prepare database "${database}". Test databases must end with _test.`);
  }

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'ems_user',
    password: process.env.DB_PASSWORD ?? 'ems_password',
    allowPublicKeyRetrieval: true,
  });

  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await connection.end();
}
