-- Original app.py inserted explicit ids. Only advance sequences that lag behind.
DO $$
DECLARE t text; seq regclass; max_id bigint; last_id bigint; called boolean;
BEGIN
  FOREACH t IN ARRAY ARRAY['teachers','students','courses','enrollments','users'] LOOP
    seq := pg_get_serial_sequence(t,'id')::regclass;
    EXECUTE format('SELECT max(id) FROM %I', t) INTO max_id;
    EXECUTE format('SELECT last_value,is_called FROM %s',seq) INTO last_id,called;
    IF max_id >= last_id AND (max_id > last_id OR NOT called) THEN
      PERFORM setval(seq,max_id,true);
    END IF;
  END LOOP;
END $$;

INSERT INTO teachers(name)
SELECT n FROM unnest(ARRAY['Иван Петров','Анна Смирнова','Дана Алиева','Олег Ким','Алия Омарова']) AS v(n)
WHERE NOT EXISTS (SELECT 1 FROM teachers WHERE name=n);
INSERT INTO students(name)
SELECT 'Студент ' || i FROM generate_series(1,5) i
WHERE NOT EXISTS (SELECT 1 FROM students WHERE name='Студент ' || i);

WITH demo(title,teacher,hours) AS (VALUES
 ('Основы SQL','Иван Петров',32), ('Веб-дизайн','Анна Смирнова',48),
 ('Алгоритмы','Дана Алиева',64), ('Python','Олег Ким',40), ('Сети','Алия Омарова',36))
INSERT INTO courses(title,teacher_id,hours,description)
SELECT d.title,(SELECT min(id) FROM teachers WHERE name=d.teacher),d.hours,'Учебная программа'
FROM demo d WHERE NOT EXISTS (SELECT 1 FROM courses c WHERE c.title=d.title);

WITH demo(n,title) AS (VALUES (1,'Основы SQL'),(2,'Веб-дизайн'),(3,'Алгоритмы'),(4,'Python'),(5,'Сети'))
INSERT INTO enrollments(student_id,course_id,grade)
SELECT (SELECT min(id) FROM students WHERE name='Студент ' || n),
       (SELECT min(id) FROM courses WHERE courses.title=demo.title),80+n FROM demo
ON CONFLICT(student_id,course_id) DO NOTHING;

INSERT INTO users(email,password_hash) VALUES
('demo1@example.invalid','$2a$10$75MKMVRTKs4mL0tWPaKEcOqpifs8NqG0z2r3e5dcsU5b0yrhzUURm'),
('demo2@example.invalid','$2a$10$h0utdm0GQ8zRcmKMODyeVOrgCq1DXbgV7wnGgUotbHcYMwuPiyfD6'),
('demo3@example.invalid','$2a$10$oHvgZych3HGwX4rB.uSQmOdKGfU.EWbbzaTARweLewq4Y3pr88/s.'),
('demo4@example.invalid','$2a$10$I9KjVpZ9yCdRZVNoFQ1Au.3fw0s/iLMra8Ka/oi19/o3cItGWrsmW'),
('demo5@example.invalid','$2a$10$tGNc5r/Ax79f2suDkdgKx.p6rewwRec.LVsw8hYkn27f/aHDyJskK') ON CONFLICT(email) DO NOTHING;
