-- Pilot club. Rule values are suggestions until the secretary confirms them.
insert into clubs (slug, name, brand_color, desk_phone, rules) values (
  'pilikula', 'Pilikula Golf Club', '#1f6f43', null,
  '{
    "intervalMin": 10,
    "windowDays": 7,
    "releaseTime": "06:00",
    "maxPlayers": 4,
    "maxBookingsPerDay": 1,
    "maxUpcoming": 3,
    "cancelCutoffHours": 2,
    "startTees": ["1", "3"],
    "weekday": { "first": "05:30", "last": "18:30" },
    "weekend": { "first": "05:30", "last": "18:30" },
    "categoryWindowDays": {},
    "guestFeeWeekday": 1000,
    "guestFeeWeekend": 1500
  }'::jsonb
) on conflict (slug) do nothing;
