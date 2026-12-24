# Wakal Awards

Сайт премии с голосованием (Supabase).

- `index.html` — светлая версия
- `index-burgundy.html` — бордово-золотая версия
- `database.sql` — схема базы для Supabase (SQL Editor → Run)
- `assets/` — фоны, сжатые из `watercolor-burgundy-gold-background.zip`

## Запуск

Можно просто открыть `index.html` в браузере. Или поднять локальный сервер:

```
npx serve .
# или
python -m http.server 8000
```

## Подключение базы

1. Создать проект в Supabase, выполнить `database.sql`.
2. В `index.html` и `index-burgundy.html` вписать `SUPABASE_URL` и `SUPABASE_KEY` (Project Settings → API).
3. Админа добавить в таблицу `admins` (uid пользователя из Authentication).
