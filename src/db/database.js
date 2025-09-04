const sqlite3 = require('sqlite3').verbose();

class Database {
  constructor(dbFilePath = '../data/task.sqlite3') {
    this.dbFilePath = dbFilePath;
    this.db = null;
  }

  async initialize() {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(this.dbFilePath, async (err) => {
        if (err) {
          console.error('Could not connect to database', err);
          reject(err);
        } else {
          console.log('Connected to SQLite database');
          try {
            // Create sync_queue table if it doesn't exist
            await this.run(`
              CREATE TABLE IF NOT EXISTS sync_queue (
                id TEXT PRIMARY KEY,
                task_id TEXT,
                operation TEXT,
                data TEXT,
                retry_count INTEGER DEFAULT 0,
                error_message TEXT,
                created_at TEXT,
                status TEXT DEFAULT 'pending'
              )
            `);

            resolve();
          } catch (e) {
            reject(e);
          }
        }
      });
    });
  }

  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve(this);
      });
    });
  }

  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  }

  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  }

  async close() {
    return new Promise((resolve, reject) => {
      if (this.db) {
        this.db.close((err) => {
          if (err) reject(err);
          else {
            console.log('Database connection closed');
            resolve();
          }
        });
      } else resolve();
    });
  }
}

module.exports = { Database };
