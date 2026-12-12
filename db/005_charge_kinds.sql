-- More kinds of charge for the later modules (all are "running balance" charges, paid any time).
alter table charges drop constraint if exists charges_kind_check;
alter table charges add constraint charges_kind_check check (kind in (
  'joining', 'dues', 'guest_fee', 'interest', 'other', 'credit_note',
  'green_fee', 'buggy', 'caddie', 'entry_fee', 'lesson', 'academy', 'range', 'clubhouse', 'event'
));
