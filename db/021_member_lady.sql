-- Lady members play off the ladies' course rating and slope of each set of tees (where the club has entered them).
alter table members add column if not exists lady boolean not null default false;
