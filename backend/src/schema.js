import { pgTable, serial, text, integer, unique, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
export const teachers = pgTable('teachers', {
  id: serial('id').primaryKey(), name: text('name').notNull()
});
export const students = pgTable('students', {
  id: serial('id').primaryKey(), name: text('name').notNull()
});
export const courses = pgTable('courses', {
  id: serial('id').primaryKey(), title: text('title').notNull(), description: text('description'),
  hours: integer('hours'), teacherId: integer('teacher_id').references(() => teachers.id, { onDelete: 'set null' })
});
export const enrollments = pgTable('enrollments', {
  id: serial('id').primaryKey(), studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }),
  courseId: integer('course_id').references(() => courses.id, { onDelete: 'cascade' }), grade: integer('grade')
}, t => [unique().on(t.studentId,t.courseId)]);
export const users = pgTable('users', {
  id: serial('id').primaryKey(), email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(), role: text('role').notNull().default('user')
}, t => [check('users_role_check',sql`${t.role} in ('user','admin')`)]);
