import { and, eq } from "drizzle-orm";
import { users } from "../schema/users.ts";
import { getDatabase } from "../client.ts";

export class PostgresUserRepository {
  private readonly database: ReturnType<typeof getDatabase>;

  constructor(database = getDatabase()) { this.database = database; }

  async findActiveByIdAndEmail(input: { userId: string; email: string }) {
    const [user] = await this.database.select({ id: users.id, email: users.email, displayName: users.displayName, status: users.status })
      .from(users)
      .where(and(eq(users.id, input.userId), eq(users.email, input.email.toLowerCase()), eq(users.status, "active")))
      .limit(1);
    return user;
  }
}
