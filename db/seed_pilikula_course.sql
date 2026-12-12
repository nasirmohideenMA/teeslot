-- Pilikula Golf Club course map: ROUGH ESTIMATE traced on 12 Dec 2026 from free Copernicus Sentinel-2
-- satellite photos (10 m detail; clear shots of 5-30 Jan 2026 and 16 Nov 2026).
-- Contains modified Copernicus Sentinel data 2026.
--
-- What is known and what is guessed:
--   * The course outline and the nine fairway corridors are visible on the photos.
--   * Hole numbers and playing direction are a best guess; the club's scorecard lengths were used to choose them.
--   * Holes 10-18 play the same fairways as 1-9 with the right-hand greens (club local rule: greens on the left
--     for holes 1-9, on the right for 10-18). Back-nine tees are moved to match the scorecard length.
--   * Green front/middle/back are ~13 m either side of the end of each fairway; expect errors of 20-30 m.
--   * Hazards are only light patches and bare strips seen on the photo, not checked.
-- Rows are marked source = 'estimate' so players see a warning. The club should drag the points into place in
-- Club settings > Course map, or record them on a course walk; saving a hole replaces its estimate.
-- Loading this file never overwrites holes the club has already mapped.
-- Load: psql "$DATABASE_URL" -f db/seed_pilikula_course.sql

insert into course_holes (club_id, hole, tees, green, hazards, source)
select c.id, v.hole, v.tees, v.green, v.hazards, 'estimate' from clubs c, (values
  (1, '[{"name":"Blue","lat":12.9248475,"lng":74.8942705},{"name":"Red","lat":12.9248679,"lng":74.8948892}]'::jsonb,
   '{"front":{"lat":12.9249409,"lng":74.8969185},"middle":{"lat":12.924939,"lng":74.8970384},"back":{"lat":12.9249371,"lng":74.8971582}}'::jsonb,
   '[{"type":"bunker","label":"Light patch right of fairway, maybe a bunker","lat":12.924577,"lng":74.8963448},{"type":"other","label":"Waste strip right","lat":12.9245767,"lng":74.8956073}]'::jsonb),
  (2, '[{"name":"Blue","lat":12.9243513,"lng":74.8971285},{"name":"Red","lat":12.9243252,"lng":74.8966193}]'::jsonb,
   '{"front":{"lat":12.9242146,"lng":74.894575},"middle":{"lat":12.9242146,"lng":74.8944551},"back":{"lat":12.9242145,"lng":74.8943353}}'::jsonb,
   '[{"type":"other","label":"Waste strip left","lat":12.9245315,"lng":74.8956073},{"type":"bunker","label":"Light patch short of green, maybe a bunker","lat":12.9241243,"lng":74.8947778}]'::jsonb),
  (3, '[{"name":"Blue","lat":12.9233098,"lng":74.8933032},{"name":"Red","lat":12.9233288,"lng":74.8937447}]'::jsonb,
   '{"front":{"lat":12.923491,"lng":74.8974224},"middle":{"lat":12.9234924,"lng":74.8975422},"back":{"lat":12.9234937,"lng":74.897662}}'::jsonb,
   '[{"type":"other","label":"Waste strip left","lat":12.9235815,"lng":74.8942249},{"type":"other","label":"Waste strip right","lat":12.9231747,"lng":74.8945016}]'::jsonb),
  (4, '[{"name":"Blue","lat":12.9230401,"lng":74.8972673},{"name":"Red","lat":12.9229774,"lng":74.89643}]'::jsonb,
   '{"front":{"lat":12.922772,"lng":74.893751},"middle":{"lat":12.9227675,"lng":74.8936313},"back":{"lat":12.922763,"lng":74.8935115}}'::jsonb,
   '[{"type":"other","label":"Waste strip right","lat":12.9231747,"lng":74.8945016}]'::jsonb),
  (5, '[{"name":"Blue","lat":12.9236267,"lng":74.8941327},{"name":"Red","lat":12.9244254,"lng":74.8940902}]'::jsonb,
   '{"front":{"lat":12.9261314,"lng":74.8939934},"middle":{"lat":12.926249,"lng":74.8939933},"back":{"lat":12.9263666,"lng":74.8939933}}'::jsonb,
   '[{"type":"other","label":"Trees left","lat":12.9248925,"lng":74.8938556}]'::jsonb),
  (6, '[{"name":"Blue","lat":12.9265203,"lng":74.8939471},{"name":"Red","lat":12.9266038,"lng":74.8938483}]'::jsonb,
   '{"front":{"lat":12.9270656,"lng":74.8932764},"middle":{"lat":12.9271541,"lng":74.8931975},"back":{"lat":12.9272425,"lng":74.8931185}}'::jsonb,
   '[]'::jsonb),
  (7, '[{"name":"Blue","lat":12.9275148,"lng":74.8934857},{"name":"Red","lat":12.9275087,"lng":74.8938429}]'::jsonb,
   '{"front":{"lat":12.9274786,"lng":74.8959574},"middle":{"lat":12.9274703,"lng":74.8960769},"back":{"lat":12.9274619,"lng":74.8961964}}'::jsonb,
   '[{"type":"other","label":"Trees left","lat":12.927651,"lng":74.8949607}]'::jsonb),
  (8, '[{"name":"Blue","lat":12.9268829,"lng":74.8963439},{"name":"Red","lat":12.9268428,"lng":74.8958722}]'::jsonb,
   '{"front":{"lat":12.92666,"lng":74.893795},"middle":{"lat":12.9266559,"lng":74.8936753},"back":{"lat":12.9266518,"lng":74.8935555}}'::jsonb,
   '[{"type":"other","label":"Trees left","lat":12.9266112,"lng":74.8951455}]'::jsonb),
  (9, '[{"name":"Blue","lat":12.927605,"lng":74.8930248},{"name":"Red","lat":12.9272012,"lng":74.8931703}]'::jsonb,
   '{"front":{"lat":12.9238494,"lng":74.8939797},"middle":{"lat":12.9237326,"lng":74.8939935},"back":{"lat":12.9236158,"lng":74.8940073}}'::jsonb,
   '[{"type":"dogleg","label":"Dogleg corner","lat":12.926068,"lng":74.8935785}]'::jsonb),
  (10, '[{"name":"Blue","lat":12.9248475,"lng":74.8942705},{"name":"Red","lat":12.9248105,"lng":74.8948394}]'::jsonb,
   '{"front":{"lat":12.9246697,"lng":74.8969141},"middle":{"lat":12.9246678,"lng":74.8970339},"back":{"lat":12.9246658,"lng":74.8971537}}'::jsonb,
   '[{"type":"bunker","label":"Light patch right of fairway, maybe a bunker","lat":12.924577,"lng":74.8963448},{"type":"other","label":"Waste strip right","lat":12.9245767,"lng":74.8956073}]'::jsonb),
  (11, '[{"name":"Blue","lat":12.9243532,"lng":74.8970911},{"name":"Red","lat":12.9243788,"lng":74.8965818}]'::jsonb,
   '{"front":{"lat":12.9244859,"lng":74.8945748},"middle":{"lat":12.9244859,"lng":74.894455},"back":{"lat":12.9244858,"lng":74.8943352}}'::jsonb,
   '[{"type":"other","label":"Waste strip left","lat":12.9245315,"lng":74.8956073},{"type":"bunker","label":"Light patch short of green, maybe a bunker","lat":12.9241243,"lng":74.8947778}]'::jsonb),
  (12, '[{"name":"Blue","lat":12.9233088,"lng":74.8933514},{"name":"Red","lat":12.9232996,"lng":74.8937932}]'::jsonb,
   '{"front":{"lat":12.9232198,"lng":74.8974255},"middle":{"lat":12.9232211,"lng":74.8975453},"back":{"lat":12.9232224,"lng":74.8976651}}'::jsonb,
   '[{"type":"other","label":"Waste strip left","lat":12.9235815,"lng":74.8942249},{"type":"other","label":"Waste strip right","lat":12.9231747,"lng":74.8945016}]'::jsonb),
  (13, '[{"name":"Blue","lat":12.9230401,"lng":74.8972371},{"name":"Red","lat":12.9230398,"lng":74.8963973}]'::jsonb,
   '{"front":{"lat":12.9230431,"lng":74.8937404},"middle":{"lat":12.9230386,"lng":74.8936207},"back":{"lat":12.9230341,"lng":74.8935009}}'::jsonb,
   '[{"type":"other","label":"Waste strip right","lat":12.9231747,"lng":74.8945016}]'::jsonb),
  (14, '[{"name":"Blue","lat":12.9245536,"lng":74.8941812},{"name":"Red","lat":12.924968,"lng":74.8942029}]'::jsonb,
   '{"front":{"lat":12.9261316,"lng":74.8942699},"middle":{"lat":12.9262491,"lng":74.8942699},"back":{"lat":12.9263667,"lng":74.8942698}}'::jsonb,
   '[{"type":"other","label":"Trees left","lat":12.9248925,"lng":74.8938556}]'::jsonb),
  (15, '[{"name":"Blue","lat":12.9265203,"lng":74.8939471},{"name":"Red","lat":12.9265203,"lng":74.8939471}]'::jsonb,
   '{"front":{"lat":12.9272444,"lng":74.8934845},"middle":{"lat":12.9273328,"lng":74.8934055},"back":{"lat":12.9274212,"lng":74.8933266}}'::jsonb,
   '[]'::jsonb),
  (16, '[{"name":"Blue","lat":12.9275148,"lng":74.8934857},{"name":"Red","lat":12.9274966,"lng":74.8936341}]'::jsonb,
   '{"front":{"lat":12.927208,"lng":74.8959378},"middle":{"lat":12.9271997,"lng":74.8960573},"back":{"lat":12.9271913,"lng":74.8961769}}'::jsonb,
   '[{"type":"other","label":"Trees left","lat":12.927651,"lng":74.8949607}]'::jsonb),
  (17, '[{"name":"Blue","lat":12.9268829,"lng":74.8963439},{"name":"Red","lat":12.9268862,"lng":74.8961443}]'::jsonb,
   '{"front":{"lat":12.9269311,"lng":74.8937854},"middle":{"lat":12.926927,"lng":74.8936656},"back":{"lat":12.9269229,"lng":74.8935458}}'::jsonb,
   '[{"type":"other","label":"Trees left","lat":12.9266112,"lng":74.8951455}]'::jsonb),
  (18, '[{"name":"Blue","lat":12.9274589,"lng":74.8930774},{"name":"Red","lat":12.9270551,"lng":74.8932229}]'::jsonb,
   '{"front":{"lat":12.9238181,"lng":74.893705},"middle":{"lat":12.9237014,"lng":74.8937187},"back":{"lat":12.9235846,"lng":74.8937325}}'::jsonb,
   '[{"type":"dogleg","label":"Dogleg corner","lat":12.926068,"lng":74.8935785}]'::jsonb)
) as v(hole, tees, green, hazards)
where c.slug = 'pilikula'
on conflict (club_id, hole) do nothing;

-- Scorecard from the club website (pilikulagolfclub.com/golf/scorecard), men's ratings.
insert into tee_sets (club_id, name, rating, slope, par, stroke_index)
select c.id, v.name, v.rating, v.slope, '{4,4,5,4,4,3,4,4,4,4,4,5,4,3,3,4,5,4}'::int[], '{15,11,5,1,9,17,13,3,7,16,18,2,4,10,14,12,6,8}'::int[]
from clubs c, (values ('Blue', 71.9, 128), ('Red', 66.5, 116)) as v(name, rating, slope)
where c.slug = 'pilikula'
on conflict (club_id, name) do nothing;
