-- User decision: scout uniform is scored once per working day, 0–5 students,
-- 2 points per student, at most 10. Principal may subsequently edit rule parameters.
update public.scoring_rules set frequency='daily',active=true
where criterion_key='scout_uniform' and active=false and frequency is null
  and formula_type='scout' and max_points=10
  and formula_config @> '{"required_students":5,"points_per_student":2}'::jsonb;
