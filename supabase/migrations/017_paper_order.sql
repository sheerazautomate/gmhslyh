-- Paper Form 3 column order; Remarks is separate and always last.
alter table public.scoring_rules add column sort_order integer;
update public.scoring_rules r set sort_order=v.sort_order from (values
 ('attendance',1),('uniform',2),('lecture_diary',3),('dress_code',4),('result_file',5),
 ('assembly_photo',6),('extra_duty',7),('classroom_decoration',8),('enrollment',9),
 ('leave',10),('daily_behaviour',11),('monthly_donation',12),('lesson_plan',13),
 ('scout_uniform',14),('social_media',15)
) v(criterion_key,sort_order) where r.criterion_key=v.criterion_key;
create unique index scoring_rules_paper_order_unique on public.scoring_rules(sort_order) where sort_order is not null;
