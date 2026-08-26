import {
  resourceQueries,
  resourceMutations,
  resourceFieldResolvers,
} from "./resource.resolver.js";
import {
  bookingQueries,
  bookingMutations,
  bookingFieldResolvers,
} from "./booking.resolver.js";

export const resolvers = {
  Query: {
    ...resourceQueries,
    ...bookingQueries,
  },
  Mutation: {
    ...resourceMutations,
    ...bookingMutations,
  },
  ...resourceFieldResolvers,
  ...bookingFieldResolvers,
};
