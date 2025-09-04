const { Database } = require('./src/db/database.js');
const { TaskService } = require('./src/services/taskService.js');
const { SyncService } = require('./src/services/syncService.js');

async function deleteFailedItems() {
  const db = new Database();
  const taskService = new TaskService(db);
  const syncService = new SyncService(db, taskService);

  await syncService.deleteAllFailedItems();
  console.log('All failed sync items deleted!');
}

deleteFailedItems();
