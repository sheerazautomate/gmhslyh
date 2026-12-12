-- The user supplied these maxima. Do not activate or guess paper tiers/frequency
-- until section 7 of plan.md is available. Explicit weekly/monthly/daily words below
-- come from the user's message, not from an assumption about the missing plan.
insert into public.scoring_rules
 (criterion_key,label_en,label_ur,frequency,input_type,tiers,entered_by,active,max_points,formula_type,formula_config)
values
 ('attendance','Attendance','حاضری',null,'number','[]','teacher',false,2,'manual','{}'),
 ('uniform','Uniform','یونیفارم',null,'number','[]','teacher',false,3,'manual','{}'),
 ('lecture_diary','Lecture diary','لیکچر ڈائری',null,'number','[]','teacher',false,1,'manual','{}'),
 ('dress_code','Dress code','لباس کا ضابطہ',null,'number','[]','teacher',false,1,'manual','{}'),
 ('result_file','Result file','رزلٹ فائل',null,'number','[]','teacher',false,5,'manual','{}'),
 ('assembly_photo','Assembly photo (teacher attendance)','اسمبلی تصویر (اساتذہ کی حاضری)',null,'number','[]','teacher',false,1,'manual','{}'),
 ('extra_duty','Extra duty','اضافی ڈیوٹی',null,'number','[]','teacher',false,1,'manual','{}'),
 ('classroom_decoration','Classroom decoration','کلاس روم کی سجاوٹ',null,'number','[]','teacher',false,5,'manual','{}'),
 ('enrollment','Enrollment','داخلہ',null,'number','[]','teacher',false,null,'per_student','{"points_per_student":3}'),
 ('daily_behaviour','Daily behaviour','روزانہ رویہ','daily','number','[]','teacher',false,2,'manual','{}'),
 ('monthly_donation','Monthly donation','ماہانہ عطیہ','monthly','number','[]','teacher',false,10,'manual','{}'),
 ('lesson_plan','Lesson plan','سبق کا منصوبہ','weekly','number','[]','teacher',false,1,'manual','{}'),
 ('social_media','Social media','سوشل میڈیا','weekly','number','[]','teacher',false,1,'manual','{}')
on conflict(criterion_key) do nothing;
