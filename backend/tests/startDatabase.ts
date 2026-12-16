import { MongoMemoryServer } from "mongodb-memory-server";

// Start the throwaway MongoDB for a test file. Two files starting at once can
// be handed the same free port, and the second's mongod then stops with
// "already in use": that one is tried again, on a new port. Any other error
// fails at once. (tasks/review-small-fixes-plan.md, PR 2)
const TRIES = 3;

export const startDatabase = async (create: () => Promise<MongoMemoryServer> = () => MongoMemoryServer.create()) => {
  for (let tried = 1; ; tried++) {
    try {
      return await create();
    } catch (error) {
      if (tried >= TRIES || !/already in use/.test(String((error as Error)?.message))) throw error;
    }
  }
};
