const mysql = require('mysql2');
const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'university'
});

db.connect(err => {
  if (err) {
    console.error('CONNECT ERR', err);
    process.exit(1);
  }

  db.query("SHOW TABLES LIKE 'users'", (err, rows) => {
    if (err) {
      console.error('SHOW TABLES ERR', err);
      process.exit(1);
    }

    console.log('users table exists:', rows.length > 0);
    if (rows.length > 0) {
      db.query('DESCRIBE users', (err, rows) => {
        if (err) {
          console.error('DESCRIBE ERR', err);
          process.exit(1);
        }
        console.log(JSON.stringify(rows, null, 2));
        process.exit(0);
      });
    } else {
      process.exit(0);
    }
  });
});
