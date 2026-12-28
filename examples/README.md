# Учебные примеры / Learning examples

Расширение / Extension: **DRAKON Railway, Petri & Model Checker** (`InExSu.vscode-drakon-railway-petri-model-checker`). Старое расширение нужно отключить или удалить; названия редакторов ниже сохранены. / Disable or uninstall the legacy extension; the editor labels below remain unchanged.

Скачайте каталог целиком, откройте файл в VS Code через **Reopen Editor With… → DRAKON Preview**. Для отдельного файла .petri.json выберите **DRAKON Preview — Сеть Петри**. Исходники не меняются при просмотре.

Download this directory, then open a file in VS Code via **Reopen Editor With… → DRAKON Preview**. For a standalone .petri.json, choose **DRAKON Preview — Сеть Петри**. Preview never edits the source.

| Файл / File | Что наблюдать / What to observe |
| --- | --- |
| [minimal.drakon](minimal.drakon) | Кнопки «ДРАКОН», «Железная дорога», «Сохранить PNG»; без формального контракта Петри недоступна. / DRAKON, Railway, Save PNG controls; without a formal contract Petri reports unsupported. |
| [hierarchy/order.drakon](hierarchy/order.drakon) | Раскройте вставку дочерней машины, вернитесь к родителю; вызовы пока не конвертируются в Петри. / Expand a child insertion, go back to parent; calls are not yet converted to Petri. |
| [finite/finite-order.drakon](finite/finite-order.drakon) | «Анализ логики»: контрпример NEW → RESERVE → DONE; затем «Сеть Петри», выберите available=true/false и выполните шаги. / Logic analysis shows an invariant counterexample; Petri projects each declared input and its actual transitions. |
| [finite/finite-order.dsl](finite/finite-order.dsl) | Тот же алгоритм в DSL; нативная схема сгенерирована из него, модель одна. Исправьте в копии sidecar значение reserved на true. / Same DSL, native example generated from it, one shared model. In a copy of the model, set reserved=true to remove the failure. |
| [order.petri.json](order.petri.json) | Отдельная цветная сеть двух заказов: оплатите B раньше резерва A, затем пуск. Подготовка требует совпадения ID оплаты и резерва. / Standalone coloured net: pay B before reserving A; run it. Join requires matching order IDs. |

В 0.11.0 откройте [order.railway](order.railway) напрямую; в 0.10.0 или для совместимости откройте [order.railway.json](order.railway.json) через **Reopen Editor With… → DRAKON Preview — Railway Programming**. Файлы побайтно одинаковы. Отправьте reserve, paid, finish, вернитесь на шаг назад; на исходном заказе анализ не находит нарушений. В копии добавьте путь из reserved в end с событием skip, чтобы получить контрпример unpaidFinish. / Open the short suffix directly in 0.11.0; use the identical legacy file in 0.10.0. Open the corresponding editor, dispatch reserve, paid, finish and replay a step. Add a reserved→end track with event skip in a copy to reproduce the unpaidFinish counterexample.

Параллельная конвертация и вывод ресурсов из произвольных схем не поддерживаются. / Automatic conversion of concurrent models and inferred resources is not supported.

Используйте **Код исходный** для реального JSON редактора VS Code и кнопку **Схема ЖД** (или **ДРАКОН** для .drakon) в его заголовке; **PNG** и **SVG** сохраняют полный исполняемый холст независимо от масштаба. / Use Source code for native JSON editing, the Railway/DRAKON title command to return, and PNG/SVG to save the entire executable map independent of zoom.

[order-labeled.ru.railway](order-labeled.ru.railway) и [order-labeled.en.railway](order-labeled.en.railway) (0.12.0+) демонстрируют явные подписи событий в диспетчерской, с неизменными ID. / These examples (0.12.0+) demonstrate authored Russian and English event labels with identical execution IDs.

## 0.13.0 — структурная дорога / Structural railway

Откройте нейтральный пример [converging-flow.drakon](../tests/fixtures/converging-flow.drakon) → «Железная дорога» → «Действия на рельсах» → «Оптимизировать». Домики и паровозы стоят на реальных путях; Да/Нет остаются отдельными рельсами, а выбор паровоза открывает упорядоченные действия и исходные ID. «Подробный вид» возвращает подробную карту.

Open the neutral [converging-flow.drakon](../tests/fixtures/converging-flow.drakon) → Railway → Actions on tracks → Optimize. Houses and locomotives rest on the actual tracks, distinct Yes/No routes remain, and selecting a locomotive's track shows ordered actions and source IDs. Detailed view restores the previous map.

## 0.14.0 — единый компактный вид / Unified compact view

Откройте `order.railway` и `converging-flow.drakon` (см. выше): одинаковые домики и паровозы, но исполняемая модель сохраняет отдельную диспетчерскую, сигналы и проверку состояний. / Open `order.railway` and `converging-flow.drakon` above: shared pictograms, distinct executable semantics and dispatcher.
