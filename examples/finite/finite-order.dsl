# Проверка заказа
  $ Управляющее состояние
    = NEW
      ? Запас доступен?
        да:
          Переход: RESERVE
        нет:
          Переход: REFUSED
    = RESERVE
      Установить резерв
      Переход: DONE
    = DONE
      Итог: ready
    = REFUSED
      Итог: rejected
