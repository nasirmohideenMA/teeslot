-- Pilot club. Rule values confirmed 10 Dec 2026; guest fee amounts are placeholders until the club sends them.
insert into clubs (slug, name, brand_color, desk_phone, rules) values (
  'pilikula', 'Pilikula Golf Club', '#1f6f43', null,
  '{
    "intervalMin": 10,
    "windowDays": 7,
    "releaseTime": "00:00",
    "maxPlayers": 4,
    "maxGuests": 3,
    "maxBookingsPerDay": 1,
    "maxUpcoming": 0,
    "cancelCutoffHours": 2,
    "startTees": ["1", "3"],
    "weekday": { "first": "05:30", "last": "18:30" },
    "weekend": { "first": "05:30", "last": "18:30" },
    "categoryWindowDays": {},
    "guestFeeWeekday": 1000,
    "guestFeeWeekend": 1500
  }'::jsonb
) on conflict (slug) do nothing;

-- Club logo and app icons (public/clubs/pilikula).
update clubs set logo = '/clubs/pilikula' where slug = 'pilikula' and logo is null;
