// A small stand-in for Cloudflare D1, backed by Node's built-in SQLite.
// Used by the API tests so they run without Cloudflare tools.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

class Statement {
  constructor(db, sql, params = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }
  bind(...params) {
    return new Statement(this.db, this.sql, params);
  }
  async all() {
    return this._all();
  }
  async first() {
    return this._all().results[0] ?? null;
  }
  async run() {
    this.db.prepare(this.sql).run(...this.params);
    return { success: true };
  }
  _all() {
    const stmt = this.db.prepare(this.sql);
    // Statements that return no rows (INSERT, DELETE...) are run instead.
    if (stmt.columns().length === 0) {
      stmt.run(...this.params);
      return { success: true, results: [] };
    }
    return { success: true, results: stmt.all(...this.params).map((row) => ({ ...row })) };
  }
}

export function createTestDb(migrationFiles) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of migrationFiles) db.exec(readFileSync(file, "utf8"));
  return {
    prepare: (sql) => new Statement(db, sql),
    // Like D1, a batch is one transaction: all statements succeed or none do.
    async batch(stmts) {
      db.exec("BEGIN");
      try {
        const out = stmts.map((s) => s._all());
        db.exec("COMMIT");
        return out;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
}
