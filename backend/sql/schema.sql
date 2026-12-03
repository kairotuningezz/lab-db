CREATE TABLE IF NOT EXISTS teachers (id serial PRIMARY KEY, name text NOT NULL);
CREATE TABLE IF NOT EXISTS students (id serial PRIMARY KEY, name text NOT NULL);
CREATE TABLE IF NOT EXISTS courses (
  id serial PRIMARY KEY, title text NOT NULL, description text, hours integer,
  teacher_id integer REFERENCES teachers(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS enrollments (
  id serial PRIMARY KEY, student_id integer REFERENCES students(id) ON DELETE CASCADE,
  course_id integer REFERENCES courses(id) ON DELETE CASCADE, grade integer,
  UNIQUE(student_id, course_id)
);
CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin'))
);
