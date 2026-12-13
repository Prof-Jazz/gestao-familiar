alter table public.pessoas add column if not exists foto text check (foto is null or (foto like 'data:image/%' and length(foto) < 400000));
