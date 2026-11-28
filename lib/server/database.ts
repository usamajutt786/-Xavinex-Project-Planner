import 'server-only';

import { MongoClient, type Db, type Document } from 'mongodb';

const connection = globalThis as typeof globalThis & { xavinexMongo?: Promise<MongoClient> };

export function mongoClient() {
  if (!connection.xavinexMongo) {
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI is required');
    const client = new MongoClient(uri, { maxPoolSize: 15, serverSelectionTimeoutMS: 8000, ignoreUndefined: true });
    connection.xavinexMongo = client.connect().catch(async (error) => {
      delete connection.xavinexMongo;
      await client.close();
      throw error;
    });
  }
  return connection.xavinexMongo;
}

export async function database() {
  return (await mongoClient()).db('xavinex_project_planner');
}


export function plannerCollection<T extends Document = Document>(db: Db, name: string) {
  return db.collection<T>(`planner_${name}`);
}
