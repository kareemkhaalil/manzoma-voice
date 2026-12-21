import { config } from '../src/config';
import { openDb, seed } from '../src/data/db';

const db = openDb(config.dbPath);
const { products, variants } = seed(db);
console.log(`Seeded ${products} products and ${variants} size/colour variants into ${config.dbPath}`);
db.close();
