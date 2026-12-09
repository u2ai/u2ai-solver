# Идея которая давно пылится на полках

Проект `submodules/u2ai-solver`
CLI: `ai-solve`
Config: `~/.ai-solver`
GitHub: `https://github.com/u2re-space/u2ai-solver`
Предназначение: Тоже сервер, а также CLI, но уже с другой целью - распознать по картинке, или решить определённую задачу, а также конвертировать форматы (md, html, katex, mathml и т.д.).
По мотивам прошлых проектов от u2re-space, вроде `CWSP-process`, часть исходников можно найти в `u2re-dev@192.168.0.200`, директория `/home/u2re-dev/U2RE.space`. 
В будущем будет применяться ещё к расширению Chrome... также можно будет делать из этой системы некие рабочие чаты (боты), с возможностью пакетной обработки. 

Предолагаемые исходники...
- `https://github.com/u2re-space/CWSP-process`
- `https://github.com/u2re-space/CWSP-crx`
- `https://github.com/u2re-space/CWSP-shared`
- `https://github.com/u2re-space/subsystem.ts`

Вообще предлагаются режимы работы:
- Просто комманда на одно действий
- Режим чата (в CLI)
- Режим сервера (сервиса)

## Дополнения к этой идеи

- Добавление ещё поддержки ego-browser'ов (в некотором смысле даже буквально, с той стороны).
- https://lite.ego.app/document/en/docs/windows/quick-start
- https://github.com/citrolabs/ego-lite
- Например могло бы сделать оттуда скриншот и распознать оттуда что-либо.
- А то и вовсе выступить в роли аналога Google Translate, но без такового.

## Вынужденные обновления к идеи

- Также будет в нём и Code Mode, как и у всех, с библиотеками математики, графики и т.д. 
- Эта система также станет своего рода инструментом и даже toolkit'ом.
- Также потянет к себе уже текущие реалии, включая shared memory, RAM, SharedArrayBuffer, subagent и worker'ы. 
