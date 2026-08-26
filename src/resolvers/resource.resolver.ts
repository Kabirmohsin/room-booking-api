import type { GraphQLContext } from "../context.js";

interface CreateResourceArgs {
  input: { name: string; capacity: number };
}

interface ResourceArgs {
  id: string;
}

export const resourceQueries = {
  resources: async (_parent: unknown, _args: unknown, ctx: GraphQLContext) => {
    return ctx.prisma.resource.findMany({ orderBy: { createdAt: "asc" } });
  },

  resource: async (
    _parent: unknown,
    args: ResourceArgs,
    ctx: GraphQLContext
  ) => {
    return ctx.prisma.resource.findUnique({ where: { id: args.id } });
  },
};

export const resourceMutations = {
  createResource: async (
    _parent: unknown,
    args: CreateResourceArgs,
    ctx: GraphQLContext
  ) => {
    const { name, capacity } = args.input;

    if (!name.trim()) {
      throw new Error("Resource name cannot be empty.");
    }
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new Error("Resource capacity must be a positive integer.");
    }

    return ctx.prisma.resource.create({ data: { name, capacity } });
  },
};

export const resourceFieldResolvers = {
  Resource: {
    bookings: async (
      parent: { id: string },
      _args: unknown,
      ctx: GraphQLContext
    ) => {
      return ctx.prisma.booking.findMany({
        where: { resourceId: parent.id },
        orderBy: { startTime: "asc" },
      });
    },
    createdAt: (parent: { createdAt: Date }) => parent.createdAt.toISOString(),
  },
};
