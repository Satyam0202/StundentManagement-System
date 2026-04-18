# 🎓 Student Management System (CRUD)

A full-stack **Student Management System** built using **Node.js, Express, and MySQL** with authentication, dashboard protection, and advanced student operations.

---

## 🚀 Features

### 🔐 Authentication
- User signup & login  
- Password hashing using `bcryptjs`  
- Session-based authentication  

### 📊 Student Management
- Add, update, delete students  
- Unique UID validation  
- Protected dashboard  

### 🔍 Smart Operations
- Search by UID or Name  
- Sort by ID, UID, Name, Marks  
- Filter by learner category  

### 📁 Export
- Download filtered student data as CSV  

---

## 🛠️ Tech Stack

- Node.js  
- Express.js  
- MySQL  
- EJS  
- bcryptjs  
- express-session  
- body-parser  

---

## 📂 Project Structure
# StundentManagement-System
crud/
│── public/
│ └── images/
│ └── create.png
│
│── views/
│ ├── dashboard.ejs
│ ├── login.ejs
│ └── signup.ejs
│
│── server.js
│── package.json
│── README.md
│── check_users_table.js
│── fix_users_password_column.js
│── all
