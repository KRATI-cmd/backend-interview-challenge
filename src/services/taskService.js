import { v4 as uuidv4 } from 'uuid';

export class TaskService {
  constructor(db) {
    this.db = db; // db is an instance of Database class
  }

  // Helper to add a task to sync queue
  async _addToSyncQueue(taskId, operation, data = {}) {
    const id = uuidv4();
    const sql = `
      INSERT INTO sync_queue (id, task_id, operation, data, status)
      VALUES (?, ?, ?, ?, ?)
    `;
    const params = [id, taskId, operation, JSON.stringify(data), 'pending'];
    try {
      await this.db.run(sql, params);
    } catch (err) {
      console.error('Error adding to sync queue:', err);
      throw err;
    }
  }

  // Create a new task
  async createTask({ title, description }) {
    const taskId = uuidv4();
    const sql = `
      INSERT INTO tasks (id, title, description, is_deleted)
      VALUES (?, ?, ?, ?)
    `;
    const params = [taskId, title || 'New Task', description || '', 0];

    try {
      await this.db.run(sql, params);

      // Add to sync queue
      await this._addToSyncQueue(taskId, 'create', { title, description });

      return { id: taskId, title, description, is_deleted: 0 };
    } catch (err) {
      console.error('Error creating task:', err);
      throw err;
    }
  }

  // Example: updateTask
  async updateTask(taskId, updates) {
    const sql = `
      UPDATE tasks
      SET title = ?, description = ?
      WHERE id = ?
    `;
    const params = [updates.title, updates.description, taskId];

    try {
      await this.db.run(sql, params);
      await this._addToSyncQueue(taskId, 'update', updates);
      return true;
    } catch (err) {
      console.error('Error updating task:', err);
      return null;
    }
  }

  // Example: soft delete
  async deleteTask(taskId) {
    const sql = `UPDATE tasks SET is_deleted = 1 WHERE id = ?`;
    try {
      await this.db.run(sql, [taskId]);
      await this._addToSyncQueue(taskId, 'delete');
      return true;
    } catch (err) {
      console.error('Error deleting task:', err);
      return false;
    }
  }
}
