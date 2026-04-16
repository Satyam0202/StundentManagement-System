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

  db.query('ALTER TABLE users MODIFY password varchar(255) NOT NULL', (err, res) => {
    if (err) {
      console.error('ALTER ERR', err);
      process.exit(1);
    }
    console.log('ALTER OK', res.message);
    process.exit(0);
  });
});
