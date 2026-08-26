import { loadFilesSync } from "@graphql-tools/load-files";
import { mergeTypeDefs } from "@graphql-tools/merge";
import { makeExecutableSchema } from "@graphql-tools/schema";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolvers } from "../resolvers/index.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

const typeDefsArray = loadFilesSync(path.join(currentDir, "*.graphql"));
const typeDefs = mergeTypeDefs(typeDefsArray);

export const schema = makeExecutableSchema({
  typeDefs,
  resolvers,
});
