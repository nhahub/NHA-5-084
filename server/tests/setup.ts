import { testDatabaseUrl } from './testDb.js';

// يُنفَّذ في كل عامل قبل تحميل أي وحدة — dotenv لا يجاوز قيمة موجودة، فيقضي على قاعدة الإنتاج
process.env.DATABASE_URL = testDatabaseUrl();
process.env.NODE_ENV = 'test';