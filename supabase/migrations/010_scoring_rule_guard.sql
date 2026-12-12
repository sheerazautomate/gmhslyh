-- Prevent accidentally activating an incomplete paper-form rule through a direct API update.
alter table public.scoring_rules add constraint active_frequency_required
 check (not active or coalesce(frequency in ('daily','weekly','monthly'),false));
alter table public.scoring_rules add constraint active_maximum_required
 check (not active or (max_points>0 or (formula_type='per_student' and max_points is null)));
alter table public.scoring_rules add constraint active_tiers_required
 check (not active or formula_type<>'tiers' or coalesce(jsonb_typeof(tiers)='array' and jsonb_array_length(tiers)>0,false));
