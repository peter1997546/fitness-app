# 設計一週課表

讀 `explanation.md` 看每個 id 為什麼成立。這頁只排步驟。條件寫在步驟前面。不要先填三天，也不要先填訓練年資。

## 先收集輸入

`ask-inputs`

1. 這份步驟只排肌肥大。
2. 問 `schedule`。記錄每週能訓練的天數，以及每堂的分鐘數。天數是 2 到 6。沒有預設天數。
3. 問 `training-status`。近一年是否已有規律阻力訓練。有，用 trained 的組數帶。沒有，用 untrained 的組數帶。沒有第三個等級。
4. 問 `prior-sets`。有紀錄時，每個家族從最近的每週直接組數開始。沒有紀錄時，一個家族同一天排 3 組，當天第一個家族可以排 4 組。不要從 2 組開始，也不要把每個家族都排成 4 組。一堂最多 24 個動作組。4 天或更多天時，每個記入的區域每週至少 6 組。一個家族只排一次、而且只有 3 組，整週就是 3 組，不合格。把第二次的 3 組放到另一天。不要把 6 組排進同一個動作。
5. 問 `pain-path`。哪個家族成員會讓關節路徑改變。那個成員先拿掉。家族留著，改用另一個成員。

## 套用不能違反的規則

`apply-rules`

1. 每個欄位寫家族，不寫器材。這是 `prescribe-families`。
2. 使用 `full-menu`、`regional-families` 和 `direct-abs`。完整的一週要有深蹲、腿伸、髖伸展、膝屈、直膝踮腳、水平推、斜推、垂直推、肩外展、肩屈曲的肘伸、肩伸展的肘伸、垂直拉、水平划、後三角、肩伸展的肘屈、肩屈曲的肘屈、軀幹屈曲。4 天加上髖屈。5 天再加上半肩伸、全肩伸和下斜推。背的加項是 `back-functions`。
3. 深蹲不計入股直肌。坐姿提踵不計入腓腸。這是 `region-left-behind`。深蹲和臀推也不計入腿後肌。這是 `squat-not-hamstrings`。
4. 被點名的肌肉若沒有對到的家族計入，不要用其他動作充數。這是 `untrained-muscle`。
5. 組數先維持。不要假設每加一組都帶來相同成長。這是 `volume-not-linear`。加減組走 `change-sets`。
6. 不要把每一組都做到 momentary failure。這是 `require-failure`。組仍要接近 failure，輕負荷更要接近。
7. 不要用痠、pump 或恢復分數加減組數。這是 `soreness-dial`。
8. 不要讀取 MEV、MAV、MRV。這是 `mev-names`。
9. 不要每堂更換家族成員。這是 `muscle-confusion`。
10. 不要依性別改次數範圍。這是 `women-reps`。
11. 不要為了課後進食時鐘改動當天的家族或組數。這是 `anabolic-window`。
12. 不要因為未滿 48 小時就禁止同一塊肌肉。這是 `rest-48h`。

## 把家族排進使用者的天數

`place-sets`

1. 用 `schedule` 的天數選 `arrangements.yaml` 裡對應的一週。`two-day-upper-lower`、`three-day-push-pull-legs`、`four-day-upper-lower`、`five-day-push-pull-legs-upper-lower`、`six-day-push-pull-legs`。不要改用三天全身，除非使用者明確要全身，而且接受一堂放進整個菜單。
2. 腿後肌同時保留膝屈和髖伸展。這是 `hamstring-cover`。
3. 每個家族的每週直接組數落在該訓練狀態的帶裡。`weekly-frequency` 允許同一塊肌肉一週出現 1 到 3 天。三天的 push-pull-legs 是一週一次。四天的 upper-lower 多半是一週兩次。
4. 一天之內，先做較大的家族，再做較小的家族。這是 `exercise-order`。推先於側平舉和肘伸。拉先於彎舉和後三角。深蹲或髖伸展先於膝屈、腿伸、小腿。
5. 讀每個家族的正肌肉和副肌肉。這是 `fractional-sets` 和 `all-at-once`。正肌肉算 1，副肌肉算 0.5，兩者都加進該肌肉的每週容量和當天容量。24 個動作組只數動作，不數半組。半組不取代直接家族。深蹲沒有腿後肌、腹或豎脊肌。
6. 一個家族在同一天是 3 或 4 組。這是 `sets-per-movement`。當天第一個家族可以是 4 組，其餘是 3 組。同一天的第二個成員併進這 4 組。`sets-per-exercise` 的預設是 3 組，第一個家族可以是 4 組。5 組是受監督的研究條件，不是這份週的預設。
7. 一堂的動作組最多 24。這是 `session-total`。用 3 組把區域排到第二次。不要把六個家族都排成 4 組來湊這個數字。
8. 一天同一塊肌肉的直接組數不要超過 session cap。這個上限來自分鐘，不是生理斷點。
9. 次數落在 5 到 30。剩餘次數用 0 到 3 來記錄。同一家族裡，路徑相同的器材可以互換。
10. 每個家族指定一個記錄成員。只在那個成員上記負荷和次數。
11. 進階用雙重進階。次數走到該欄位的上緣，再加重，次數回到下緣。

`examples/three-day-push-pull-legs.yaml`、`examples/four-day-upper-lower.yaml`、`examples/five-day-push-pull-legs-upper-lower.yaml` 是三個輸入下的說明週。它們不是這個人的預設。

## 每週結束後改組數

`change-sets`

1. 看每個家族的記錄成員。這是 `set-change`。
2. 這一週次數增加，或負荷增加。下週組數不變。
3. 連續兩週都做完預定組數，也達到目標剩餘次數，但次數和負荷都沒上升。下週這個家族加 1 組。這一天已經有 4 組，就改加在另一天。沒有別的天，或已經在每週組數帶上緣，就不要加。
4. 連續兩週在同樣剩餘次數下，次數或負荷下降。下週這個家族減 1 組。
5. 預定的組沒有做完。下週這個家族減 1 組。
6. `pain-path` 成立。當天拿掉那個成員。不要等兩週。
7. 表現還在下降時，組數可以低於帶的下緣。下緣不是地板。

檢查排好的週。

```
python3 scripts/check-program-design.py
```
