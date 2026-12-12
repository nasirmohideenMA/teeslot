-- My bag: the clubs a player carries, their own carry distances and favourites. Null = the standard bag.
alter table members add column if not exists bag jsonb;

-- Ground heights over the course for uphill/downhill ("plays like") distances.
-- {west, north, step (degrees), cols, rows, h: [metres, row by row from the north edge]}. Null = not known.
alter table clubs add column if not exists course_heights jsonb;
