# Defence notes

<!-- Exercise 5 writes this, before the defence, while the project is fresh.
     These are your own answers, in your own words. The question bank is on the course
     site under Resources → The defence. The committee will not ask whether an agent
     wrote the code; everyone in the room knows it did, and the course required it.
     It will ask whether the system is yours. -->

## What it does

Това е учебен проект за целите на упражненията по ПИ. Създаден е с научна цели ще се използва за курасова работа, както са изискванията на упражненията.

## The three files I will open

<!-- Pick them now, not on the day. One should show a rule being enforced,
     one should show a boundary between layers, one is yours to choose. -->

1. `src/services/event.service.js`, because тук се правят всички заявки и проверки на събитията, това е най-важния сървис.
2. `src/routes/event.routes.js`, because тук се създават реалните пътища към HTTP заявките и се превеждат грешкита ако има такива, прави проверка само на това дали има такъв потребител и такова събитие.
3. `mcp-server/server.js`, because защото показва, че правилата са на правилното място, през тоукъна вижда кой е потребителя и после агентът вика инструментите, а те минават през същия event.service.js като уеб страницата, така че и агентът не може да отпише чужд човек.

## Decisions I can defend

<!-- One paragraph each: what I chose, what I rejected, and what would change my mind.
     "The agent chose it" is not an answer. -->

- Stack: Node 22 + Express + PostgreSQL, с обикновен HTML/CSS/JS без React. Мислех за Java/Spring, но курсът и примерите са на Node, а един език за сървъра, тестовете и MCP сървъра е по-просто. PostgreSQL, защото записванията искат транзакция и заключване на реда, за да не се надхвърли капацитетът. Бих сменил с React, ако екраните станат много и сложни.
- Where the rules live: В src/services/. Route-ът проверява само дали има вход (401) и формата на id-то (400), а SQL е само в src/db/. Отхвърлих правила в route-а, защото тогава MCP сървърът щеше да ги заобикаля. Сега HTTP и MCP викат един и същ service. Бих го преосмислил, ако правилата трябва да важат и за директни промени в базата: тогава част от тях биха отишли в constraint-и в базата, както вече е CHECK (capacity > 0)
- Authentication and authorization: Паролите са scrypt хеш със salt и се сравняват с timingSafeEqual. Сесиите са в PostgreSQL, а при вход се прави regenerate. Google входът е с state и PKCE. Акаунтите никога не се сливат само по имейл, а свързването става след повторно въвеждане на паролата. Авторизацията е в service-а: отписването на чуждо записване дава 403. Отхвърлих JWT, защото сесия в базата може да се прекрати веднага. Бих добавил ограничение на опитите за вход, ако приложението се ползва реално, защото това е пропуск в READINESS.md.
- The model, and why that one: gemini-3-flash-preview. Приема текст и изображение, така че един модел прави и черновата на описание, и извличането от плакат. Отговаря под 10-те секунди timeout и струва около $0.001 на заявка. Отхвърлих gemini-3.8-flash (по-скъп, $0.75/$3.75 за 1M токена). Отговорът на модела винаги минава проверка: бъдеща дата, положителен капацитет, PNG/JPEG до 4 MB. При грешка или timeout има резервен вариант, така че без модела приложението пак работи. Бих сменил модела, ако спре да е preview или ако извличането от плакати греши често.
- What the MCP server exposes, and what it deliberately does not: Три инструмента за обикновен член: list_upcoming_events, register_for_event, cancel_registration. Всички викат същия event.service.js. Потребителят се определя от MCP_TOKEN, който в базата е само SHA-256 хеш (mcp_tokens). Нарочно няма създаване на събития, списък със записаните (лични данни) и никакви действия на организатор: агентът е с правата на член и не може да види повече от член. Бих добавил организаторски инструменти само с отделен токен за организатор.
- The database shape: Таблиците са users, events и registrations. Връзката много-към-много между потребители и събития е в registrations с UNIQUE (event_id, user_id), така че двойно записване е невъзможно и на ниво база. Към тях идват user_identities за Google (UNIQUE (provider, provider_user_id)), mcp_tokens и session. Шест номерирани миграции, 001–006. Изтриването на събитие трие и записванията му (ON DELETE CASCADE). Отхвърлих отделна таблица за клубове, защото в тази версия събитието има само организатор (organizer_id). Бих я добавил, ако един клуб има няколко организатори.

## How I know it works

<!-- Evidence, not claims. Which tests prove which acceptance criteria, what the
     coverage numbers are and what they do not tell you, what you checked by hand. -->
**Тестове → критерии.** Всеки критерий AC-1…AC-24 от `SPEC.md` е в името на поне един тест; таблицата „Traceability“ в `SPEC.md` показва кой файл покрива кой критерий, а `node checks/ex3.mjs` проверява, че няма критерий без тест. Правилата се тестват на три нива: в service-а (`test/services/event.service.test.js`), през HTTP (`test/routes/event.routes.test.js`) и през MCP (`test/mcp-server/server.test.js`), така че например AC-16 („не мога да отпиша чуждо записване“) е доказан и през уеба, и през агента. Функцията с модела се тества с фалшив клиент: успех, timeout, грешен изход и резервен вариант, без истинска заявка към Google. Общо 137 теста, всички минават; CI ги пуска на всеки push.

**Покритие.** `npm run coverage` изисква 100% редове, функции и разклонения за `src/services/` и поне 80% за целия `src/`; сега е 82.41% редове (86.36% разклонения, 88.62% функции). CI е червен под прага, видях го нарочно (run #10). Покритието казва само, че редът се е изпълнил, не че тестът проверява правилния резултат. Правилото за пълно събитие е доказано (AC-1), а `withEventLock` е тестван с истинска база за една заявка и за rollback (`test/db/data-access.test.js`), но нямам тест, в който двама се записват едновременно за последното място; там разчитам на `SELECT … FOR UPDATE`, без доказателство.

**На ръка.** На живия сайт: друг член, който отписва моето записване, получава 403, собственикът 200; невалиден JSON дава 400 с едно изречение, непознат адрес „Not found“; с грешен `DATABASE_URL` `/health` връща 503. Commit със счупен тест направи CI червен и Render не го пусна; събитие оцеля след нов deploy. В браузъра: Lighthouse Accessibility 96 и CLS 0, изгледи на 380, 768 и 1280 px, целият поток само с клавиатура, тъмна тема; скрийншотите са в `docs/ui/`.

## What is wrong with it

<!-- List your gaps before the committee does. Ranked by risk, from READINESS.md. -->
По риск, от `READINESS.md` раздел 7:
1. Демо акаунтите бяха с паролата `password123` от README на живия сайт; на 6 декември смених паролите на трите в Neon със случайни и старата вече дава 401. Остава рискът, че `db:setup` пак ги създава с публичната парола, ако някой го пусне срещу Neon.
2. Миграциите не са част от deploy-а; пуснах ги на Neon на ръка. Deploy с нова миграция ще се счупи, докато някой не се сети да я пусне.
3. Бавно възстановяване: rollback отне около 12 минути и изключи Auto-Deploy; безплатната инстанция се събужда за около 50 s.
4. `npm run db:setup` изпразва всички таблици преди seed; пуснат по грешка срещу Neon, трие истинските данни.
5. Отговорите на `/api` могат да се кешират от браузъра (304 на `/api/auth/me` показа старо състояние след вход с Google).
6. Няма ограничение на опитите за вход и на заявките към модела.
7. Нямам тест за двама, които се записват едновременно за последното място; заключването е в кода, но не е доказано.
8. MCP сървърът не е публикуван; работи само локално през stdio. Организаторите не могат да редактират или отменят събития в тази версия.


## The thing in this repository I did not write and cannot explain

<!-- Answer this one honestly, in writing, before the defence. Everybody has one.
     Finding it now means you either learn it or say so plainly on the day, and both
     of those go better than being shown it by somebody else. -->
