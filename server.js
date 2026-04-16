const express = require('express');
const app = express();

const mysql = require('mysql2');
const bodyParser = require('body-parser');
const session = require('express-session');
const bcrypt = require('bcryptjs');

app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(express.static('public'));
app.set('view engine', 'ejs');

app.use(session({
  secret: 'replace-with-a-secure-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 2 * 60 * 60 * 1000,
    sameSite: 'lax'
  }
}));

const requireAuth = (req, res, next) => {
  if (req.session && req.session.userId) {
    return next();
  }
  return res.redirect('/?error=' + encodeURIComponent('Please login first'));
};


// ================= DATABASE CONNECTION =================
const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '',   
  database: 'university'
});

function getDashboardFilters(query) {
  const search = (query.search || '').trim();
  const searchBy = query.searchBy === 'name' ? 'name' : 'uid';
  const learnerTypeOptions = ['all', 'slow', 'average', 'fast'];
  const learnerType = learnerTypeOptions.includes(query.learnerType) ? query.learnerType : 'all';
  const sortByOptions = ['id', 'uid', 'name', 'marks'];
  const sortBy = sortByOptions.includes(query.sortBy) ? query.sortBy : 'id';
  const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  const exportFrom = Math.max(parseInt(query.exportFrom, 10) || 1, 1);
  const exportTo = Math.max(parseInt(query.exportTo, 10) || 0, 0);

  return {
    search: search,
    searchBy: searchBy,
    learnerType: learnerType,
    sortBy: sortBy,
    sortOrder: sortOrder,
    exportFrom: exportFrom,
    exportTo: exportTo
  };
}

function buildStudentsQuery(filters) {
  let sql = 'SELECT * FROM students';
  const params = [];
  const conditions = [];

  if (filters.search) {
    if (filters.searchBy === 'name') {
      conditions.push('name LIKE ?');
      params.push(`%${filters.search}%`);
    } else {
      conditions.push('uid LIKE ?');
      params.push(`%${filters.search}%`);
    }
  }

  if (filters.learnerType === 'slow') {
    conditions.push('marks <= ?');
    params.push(40);
  } else if (filters.learnerType === 'average') {
    conditions.push('marks > ? AND marks <= ?');
    params.push(40, 75);
  } else if (filters.learnerType === 'fast') {
    conditions.push('marks > ?');
    params.push(75);
  }

  if (conditions.length > 0) {
    sql += ' WHERE ' + conditions.join(' AND ');
  }

  sql += ` ORDER BY ${filters.sortBy} ${filters.sortOrder.toUpperCase()}`;

  return {
    sql: sql,
    params: params
  };
}

function getStudents(filters, callback) {
  const queryData = buildStudentsQuery(filters);
  db.query(queryData.sql, queryData.params, callback);
}

function escapeCsvValue(value) {
  const stringValue = String(value ?? '');
  return `"${stringValue.replace(/"/g, '""')}"`;
}

function buildExportRows(students, filters) {
  const fromIndex = filters.exportFrom - 1;
  const toIndex = filters.exportTo > 0 ? filters.exportTo : students.length;
  const slicedStudents = students.slice(fromIndex, toIndex);

  if (filters.exportTo > 0 && filters.exportFrom > filters.exportTo) {
    return {
      error: 'From S.No. cannot be greater than To S.No.'
    };
  }

  if (slicedStudents.length === 0) {
    return {
      error: 'No records found in the selected export range.'
    };
  }

  const rows = [
    ['S.No.', 'ID', 'UID', 'Name', 'Marks', 'Learner']
  ];

  slicedStudents.forEach((student, index) => {
    const learnerLabel = student.marks <= 40 ? 'Slow' : student.marks <= 75 ? 'Average' : 'Fast';
    rows.push([
      fromIndex + index + 1,
      student.id,
      student.uid,
      student.name,
      student.marks,
      learnerLabel
    ]);
  });

  return {
    rows: rows
  };
}

function ensureStudentUidUniqueIndex() {
  const checkIndexQuery = `
    SELECT COUNT(1) AS indexCount
    FROM information_schema.statistics
    WHERE table_schema = ?
      AND table_name = 'students'
      AND index_name = 'unique_student_uid'
  `;

  db.query(checkIndexQuery, [db.config.database], (checkErr, result) => {
    if (checkErr) {
      console.log("Unable to verify UID index", checkErr);
      return;
    }

    if (result[0].indexCount > 0) {
      return;
    }

    db.query(
      'ALTER TABLE students ADD CONSTRAINT unique_student_uid UNIQUE (uid)',
      (alterErr) => {
        if (alterErr) {
          console.log("Unable to create unique UID constraint", alterErr);
          return;
        }

        console.log("Unique UID constraint ready");
      }
    );
  });
}

db.connect((err) => {
  if (err) {
    console.log(err);
    return;
  }
  console.log("MySQL Connected...");
  ensureStudentUidUniqueIndex();
});


// ================= HOME (LOGIN PAGE) =================
app.get('/', (req, res) => {
  const message = req.query.message || '';
  const error = req.query.error || '';
  res.render('login', { message, error });
});

// ================= SIGNUP PAGE =================
app.get('/signup', (req, res) => {
  const message = req.query.message || '';
  const error = req.query.error || '';
  res.render('signup', { message, error });
});

// ================= SIGNUP =================
app.post('/signup', (req, res) => {
  const { email, password, confirmPassword } = req.body;

  if (!email || !password || !confirmPassword) {
    return res.redirect('/signup?error=' + encodeURIComponent('All fields are required'));
  }

  if (password !== confirmPassword) {
    return res.redirect('/signup?error=' + encodeURIComponent('Passwords do not match'));
  }

  db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [email], (err, result) => {
    if (err) {
      console.log(err);
      return res.redirect('/signup?error=' + encodeURIComponent('Database Error'));
    }

    if (result.length > 0) {
      return res.redirect('/signup?error=' + encodeURIComponent('Email already registered'));
    }

    bcrypt.hash(password, 10, (hashErr, hashedPassword) => {
      if (hashErr) {
        console.log(hashErr);
        return res.redirect('/signup?error=' + encodeURIComponent('Error securing password'));
      }

      db.query(
        'INSERT INTO users (email, password) VALUES (?, ?)',
        [email, hashedPassword],
        (insertErr) => {
          if (insertErr) {
            console.log(insertErr);
            return res.redirect('/signup?error=' + encodeURIComponent('Unable to create account'));
          }

          return res.redirect('/?message=' + encodeURIComponent('Signup successful. Please login'));
        }
      );
    });
  });
});

// ================= LOGIN =================
app.post('/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.redirect('/?error=' + encodeURIComponent('Please enter email and password'));
  }

  db.query('SELECT id, email, password FROM users WHERE email = ? LIMIT 1', [email], (err, results) => {
    if (err) {
      console.log(err);
      return res.redirect('/?error=' + encodeURIComponent('Database Error'));
    }

    if (results.length === 0) {
      return res.redirect('/?error=' + encodeURIComponent('Invalid email or password'));
    }

    const user = results[0];
    bcrypt.compare(password, user.password, (compareErr, isMatch) => {
      if (compareErr) {
        console.log(compareErr);
        return res.redirect('/?error=' + encodeURIComponent('Authentication failed'));
      }

      if (!isMatch) {
        return res.redirect('/?error=' + encodeURIComponent('Invalid email or password'));
      }

      req.session.userId = user.id;
      req.session.userEmail = user.email;
      res.redirect('/dashboard');
    });
  });
});

// ================= LOGOUT =================
app.get('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.log(err);
      return res.redirect('/dashboard?error=' + encodeURIComponent('Unable to logout'));
    }

    res.clearCookie('connect.sid');
    res.redirect('/?message=' + encodeURIComponent('You have logged out successfully'));
  });
});

// ================= DASHBOARD =================
app.get('/dashboard', requireAuth, (req, res) => {
  const filters = getDashboardFilters(req.query);
  const search = filters.search;
  const searchBy = filters.searchBy;
  const learnerType = filters.learnerType;
  const sortBy = filters.sortBy;
  const sortOrder = filters.sortOrder;
  const editId = parseInt(req.query.editId, 10) || null;
  const message = req.query.message || '';
  const error = req.query.error || '';

  getStudents(filters, (err, students) => {
    if (err) {
      console.log(err);
      return res.send("Error fetching data");
    }

    const selectedStudent = editId
      ? students.find((student) => student.id === editId) || null
      : null;

    res.render('dashboard', {
      students: students,
      selectedStudent: selectedStudent,
      search: search,
      searchBy: searchBy,
      learnerType: learnerType,
      sortBy: sortBy,
      sortOrder: sortOrder,
      exportFrom: filters.exportFrom,
      exportTo: filters.exportTo,
      editId: editId,
      message: message,
      error: error,
      userEmail: req.session.userEmail
    });
  });
});


// ================= DOWNLOAD CSV =================
app.get('/downloadStudentsCsv', requireAuth, (req, res) => {
  const filters = getDashboardFilters(req.query);

  getStudents(filters, (err, students) => {
    if (err) {
      console.log(err);
      return res.send("Error downloading data");
    }

    const exportData = buildExportRows(students, filters);

    if (exportData.error) {
      return res.redirect('/dashboard?error=' + encodeURIComponent(exportData.error));
    }

    const csvContent = exportData.rows
      .map((row) => row.map(escapeCsvValue).join(','))
      .join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=students_export.csv');
    res.send(csvContent);
  });
});
// ================= ADD STUDENT =================
app.post('/addStudent', requireAuth, (req, res) => {
  const uid = (req.body.uid || '').trim();
  const name = (req.body.name || '').trim();
  const marks = req.body.marks;

  if (!uid || !name || !marks) {
    return res.redirect('/dashboard?error=' + encodeURIComponent('All fields are required'));
  }

  db.query(
    'SELECT id FROM students WHERE uid = ? LIMIT 1',
    [uid],
    (checkErr, result) => {
      if (checkErr) {
        console.log(checkErr);
        return res.redirect('/dashboard?error=' + encodeURIComponent('Database Error'));
      }

      if (result.length > 0) {
        return res.redirect('/dashboard?error=' + encodeURIComponent('Duplicate UID is not allowed'));
      }

      db.query(
        'INSERT INTO students (uid, name, marks) VALUES (?, ?, ?)',
        [uid, name, marks],
        (insertErr) => {
          if (insertErr) {
            console.log(insertErr);

            if (insertErr.code === 'ER_DUP_ENTRY') {
              return res.redirect('/dashboard?error=' + encodeURIComponent('Duplicate UID is not allowed'));
            }

            return res.redirect('/dashboard?error=' + encodeURIComponent('Insert Error'));
          }

          res.redirect('/dashboard?message=' + encodeURIComponent('Student added successfully'));
        }
      );
    }
  );
});


// ================= UPDATE STUDENT =================
app.post('/updateStudent', requireAuth, (req, res) => {
  const id = req.body.id;
  const uid = (req.body.uid || '').trim();
  const name = (req.body.name || '').trim();
  const marks = req.body.marks;

  if (!id || !uid || !name || !marks) {
    return res.redirect('/dashboard?error=' + encodeURIComponent('All fields are required for update'));
  }

  db.query(
    'SELECT id FROM students WHERE uid = ? AND id != ? LIMIT 1',
    [uid, id],
    (checkErr, result) => {
      if (checkErr) {
        console.log(checkErr);
        return res.redirect('/dashboard?error=' + encodeURIComponent('Database Error'));
      }

      if (result.length > 0) {
        return res.redirect('/dashboard?error=' + encodeURIComponent('Another student already uses this UID'));
      }

      db.query(
        'UPDATE students SET uid = ?, name = ?, marks = ? WHERE id = ?',
        [uid, name, marks, id],
        (updateErr) => {
          if (updateErr) {
            console.log(updateErr);

            if (updateErr.code === 'ER_DUP_ENTRY') {
              return res.redirect('/dashboard?error=' + encodeURIComponent('Another student already uses this UID'));
            }

            return res.redirect('/dashboard?error=' + encodeURIComponent('Update Error'));
          }

          res.redirect('/dashboard?message=' + encodeURIComponent('Student updated successfully'));
        }
      );
    }
  );
});


// ================= DELETE STUDENT =================
app.post('/deleteStudent', requireAuth, (req, res) => {
  const id = req.body.id;

  if (!id) {
    return res.redirect('/dashboard?error=' + encodeURIComponent('Student ID is required'));
  }

  db.query(
    'DELETE FROM students WHERE id = ?',
    [id],
    (deleteErr) => {
      if (deleteErr) {
        console.log(deleteErr);
        return res.redirect('/dashboard?error=' + encodeURIComponent('Delete Error'));
      }

      res.redirect('/dashboard?message=' + encodeURIComponent('Student deleted successfully'));
    }
  );
});


// ================= SERVER =================
app.listen(3000, () => {
  console.log("Server running on port 3000");
});
