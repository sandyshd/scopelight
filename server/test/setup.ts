// Loaded before every unit test file (see the "test" script). Unit tests never use a
// database: env.ts needs these values to load, and the unreachable address makes any
// query a test forgot to fake fail straight away instead of reaching a real database.
process.env.DATABASE_URL = "postgresql://unit-tests@127.0.0.1:1/none";
process.env.JWT_SECRET = "unit-tests";
