export const programSource = {
  "categories": [
    {
      "id": "shoulder_adduction_pull",
      "label": "肩內收垂直拉"
    },
    {
      "id": "close_elbow_pull",
      "label": "貼肘肩伸水平拉"
    },
    {
      "id": "shoulder_abduction",
      "label": "肩外展"
    },
    {
      "id": "horizontal_abduction",
      "label": "水平外展"
    },
    {
      "id": "flat_press",
      "label": "平推"
    },
    {
      "id": "incline_press",
      "label": "上斜推"
    },
    {
      "id": "open_elbow_row",
      "label": "開肘水平拉"
    },
    {
      "id": "overhead_elbow_extension",
      "label": "過頭肘伸"
    },
    {
      "id": "arms_down_elbow_extension",
      "label": "貼身肘伸"
    },
    {
      "id": "elbow_flexion",
      "label": "肘屈"
    },
    {
      "id": "squat",
      "label": "蹲"
    },
    {
      "id": "knee_extension",
      "label": "膝伸"
    },
    {
      "id": "hip_hinge",
      "label": "髖鉸鏈"
    },
    {
      "id": "seated_knee_flexion",
      "label": "坐姿膝屈"
    },
    {
      "id": "standing_plantarflexion",
      "label": "站姿蹠屈"
    },
    {
      "id": "hip_abduction",
      "label": "髖外展"
    }
  ],
  "slots": [
    {
      "id": "vertical_pull",
      "bucket": "lats",
      "role": "compound",
      "categoryId": "shoulder_adduction_pull",
      "reps": [
        6,
        10
      ],
      "rir": [
        2,
        3
      ],
      "restSec": [
        120,
        180
      ]
    },
    {
      "id": "straight_arm",
      "bucket": "lats",
      "role": "isolation",
      "categoryId": "close_elbow_pull",
      "reps": [
        10,
        15
      ],
      "rir": [
        1,
        2
      ],
      "restSec": [
        60,
        90
      ]
    },
    {
      "id": "lateral_raise",
      "bucket": "side_delts",
      "role": "isolation",
      "categoryId": "shoulder_abduction",
      "reps": [
        12,
        20
      ],
      "rir": [
        1,
        2
      ],
      "restSec": [
        60,
        90
      ]
    },
    {
      "id": "rear_fly",
      "bucket": "rear_delts",
      "role": "isolation",
      "categoryId": "horizontal_abduction",
      "reps": [
        12,
        20
      ],
      "rir": [
        1,
        2
      ],
      "restSec": [
        60,
        90
      ]
    },
    {
      "id": "horizontal_press",
      "bucket": "chest",
      "role": "compound",
      "categoryId": "flat_press",
      "reps": [
        6,
        10
      ],
      "rir": [
        2,
        3
      ],
      "restSec": [
        120,
        180
      ]
    },
    {
      "id": "incline_press",
      "bucket": "chest",
      "role": "compound",
      "categoryId": "incline_press",
      "reps": [
        6,
        10
      ],
      "rir": [
        2,
        3
      ],
      "restSec": [
        120,
        180
      ]
    },
    {
      "id": "horizontal_row",
      "bucket": "mid_back",
      "role": "compound",
      "categoryId": "open_elbow_row",
      "reps": [
        6,
        10
      ],
      "rir": [
        2,
        3
      ],
      "restSec": [
        120,
        180
      ]
    },
    {
      "id": "overhead_extension",
      "bucket": "triceps",
      "role": "isolation",
      "categoryId": "overhead_elbow_extension",
      "reps": [
        10,
        15
      ],
      "rir": [
        1,
        2
      ],
      "restSec": [
        60,
        90
      ]
    },
    {
      "id": "arms_down_extension",
      "bucket": "triceps",
      "role": "isolation",
      "categoryId": "arms_down_elbow_extension",
      "reps": [
        10,
        15
      ],
      "rir": [
        1,
        2
      ],
      "restSec": [
        60,
        90
      ]
    },
    {
      "id": "curl",
      "bucket": "biceps",
      "role": "isolation",
      "categoryId": "elbow_flexion",
      "reps": [
        10,
        15
      ],
      "rir": [
        1,
        2
      ],
      "restSec": [
        60,
        90
      ]
    },
    {
      "id": "squat_pattern",
      "bucket": "quads",
      "role": "compound",
      "categoryId": "squat",
      "reps": [
        6,
        10
      ],
      "rir": [
        2,
        3
      ],
      "restSec": [
        120,
        180
      ]
    },
    {
      "id": "knee_extension",
      "bucket": "quads",
      "role": "isolation",
      "categoryId": "knee_extension",
      "reps": [
        10,
        15
      ],
      "rir": [
        1,
        2
      ],
      "restSec": [
        60,
        90
      ]
    },
    {
      "id": "hinge",
      "bucket": "hamstrings",
      "role": "compound",
      "categoryId": "hip_hinge",
      "reps": [
        6,
        10
      ],
      "rir": [
        2,
        3
      ],
      "restSec": [
        120,
        180
      ]
    },
    {
      "id": "seated_leg_curl",
      "bucket": "hamstrings",
      "role": "isolation",
      "categoryId": "seated_knee_flexion",
      "reps": [
        10,
        15
      ],
      "rir": [
        1,
        2
      ],
      "restSec": [
        60,
        90
      ]
    },
    {
      "id": "standing_calf",
      "bucket": "calves",
      "role": "isolation",
      "categoryId": "standing_plantarflexion",
      "reps": [
        10,
        15
      ],
      "rir": [
        1,
        2
      ],
      "restSec": [
        60,
        90
      ]
    },
    {
      "id": "hip_abduction",
      "bucket": "glute_med",
      "role": "isolation",
      "categoryId": "hip_abduction",
      "reps": [
        12,
        20
      ],
      "rir": [
        1,
        2
      ],
      "restSec": [
        60,
        90
      ]
    }
  ],
  "weeks": [
    {
      "id": "three_day",
      "dayCount": 3,
      "days": [
        {
          "id": "full_a",
          "label": "全身 A",
          "blocks": [
            {
              "slotId": "vertical_pull",
              "sets": 4
            },
            {
              "slotId": "lateral_raise",
              "sets": 4
            },
            {
              "slotId": "horizontal_press",
              "sets": 2
            },
            {
              "slotId": "horizontal_row",
              "sets": 2
            },
            {
              "slotId": "squat_pattern",
              "sets": 2
            },
            {
              "slotId": "rear_fly",
              "sets": 2
            },
            {
              "slotId": "hip_abduction",
              "sets": 2
            }
          ]
        },
        {
          "id": "full_b",
          "label": "全身 B",
          "blocks": [
            {
              "slotId": "vertical_pull",
              "sets": 2
            },
            {
              "slotId": "straight_arm",
              "sets": 2
            },
            {
              "slotId": "lateral_raise",
              "sets": 4
            },
            {
              "slotId": "incline_press",
              "sets": 2
            },
            {
              "slotId": "horizontal_row",
              "sets": 2
            },
            {
              "slotId": "hinge",
              "sets": 2
            },
            {
              "slotId": "rear_fly",
              "sets": 2
            },
            {
              "slotId": "standing_calf",
              "sets": 3
            }
          ]
        },
        {
          "id": "full_c",
          "label": "全身 C",
          "blocks": [
            {
              "slotId": "straight_arm",
              "sets": 2
            },
            {
              "slotId": "squat_pattern",
              "sets": 2
            },
            {
              "slotId": "hinge",
              "sets": 2
            },
            {
              "slotId": "knee_extension",
              "sets": 2
            },
            {
              "slotId": "seated_leg_curl",
              "sets": 2
            },
            {
              "slotId": "overhead_extension",
              "sets": 2
            },
            {
              "slotId": "arms_down_extension",
              "sets": 2
            },
            {
              "slotId": "curl",
              "sets": 4
            },
            {
              "slotId": "hip_abduction",
              "sets": 2
            },
            {
              "slotId": "standing_calf",
              "sets": 3
            }
          ]
        }
      ]
    },
    {
      "id": "four_day",
      "dayCount": 4,
      "days": [
        {
          "id": "upper_a",
          "label": "上肢 A",
          "blocks": [
            {
              "slotId": "vertical_pull",
              "sets": 3
            },
            {
              "slotId": "straight_arm",
              "sets": 2
            },
            {
              "slotId": "lateral_raise",
              "sets": 4
            },
            {
              "slotId": "horizontal_press",
              "sets": 3
            },
            {
              "slotId": "horizontal_row",
              "sets": 2
            },
            {
              "slotId": "rear_fly",
              "sets": 2
            },
            {
              "slotId": "overhead_extension",
              "sets": 2
            },
            {
              "slotId": "curl",
              "sets": 2
            }
          ]
        },
        {
          "id": "lower_a",
          "label": "下肢 A",
          "blocks": [
            {
              "slotId": "squat_pattern",
              "sets": 3
            },
            {
              "slotId": "hinge",
              "sets": 2
            },
            {
              "slotId": "knee_extension",
              "sets": 2
            },
            {
              "slotId": "seated_leg_curl",
              "sets": 2
            },
            {
              "slotId": "hip_abduction",
              "sets": 2
            },
            {
              "slotId": "standing_calf",
              "sets": 3
            }
          ]
        },
        {
          "id": "upper_b",
          "label": "上肢 B",
          "blocks": [
            {
              "slotId": "vertical_pull",
              "sets": 3
            },
            {
              "slotId": "straight_arm",
              "sets": 2
            },
            {
              "slotId": "lateral_raise",
              "sets": 4
            },
            {
              "slotId": "incline_press",
              "sets": 3
            },
            {
              "slotId": "horizontal_row",
              "sets": 2
            },
            {
              "slotId": "rear_fly",
              "sets": 2
            },
            {
              "slotId": "arms_down_extension",
              "sets": 2
            },
            {
              "slotId": "curl",
              "sets": 2
            }
          ]
        },
        {
          "id": "lower_b",
          "label": "下肢 B",
          "blocks": [
            {
              "slotId": "squat_pattern",
              "sets": 3
            },
            {
              "slotId": "hinge",
              "sets": 2
            },
            {
              "slotId": "seated_leg_curl",
              "sets": 2
            },
            {
              "slotId": "hip_abduction",
              "sets": 2
            },
            {
              "slotId": "standing_calf",
              "sets": 3
            }
          ]
        }
      ]
    },
    {
      "id": "five_day",
      "dayCount": 5,
      "days": [
        {
          "id": "push",
          "label": "推",
          "blocks": [
            {
              "slotId": "lateral_raise",
              "sets": 4
            },
            {
              "slotId": "horizontal_press",
              "sets": 2
            },
            {
              "slotId": "incline_press",
              "sets": 2
            },
            {
              "slotId": "overhead_extension",
              "sets": 2
            },
            {
              "slotId": "arms_down_extension",
              "sets": 2
            }
          ]
        },
        {
          "id": "pull",
          "label": "拉",
          "blocks": [
            {
              "slotId": "vertical_pull",
              "sets": 3
            },
            {
              "slotId": "straight_arm",
              "sets": 2
            },
            {
              "slotId": "horizontal_row",
              "sets": 4
            },
            {
              "slotId": "rear_fly",
              "sets": 2
            },
            {
              "slotId": "curl",
              "sets": 6
            }
          ]
        },
        {
          "id": "legs",
          "label": "腿",
          "blocks": [
            {
              "slotId": "squat_pattern",
              "sets": 4
            },
            {
              "slotId": "hinge",
              "sets": 2
            },
            {
              "slotId": "knee_extension",
              "sets": 2
            },
            {
              "slotId": "seated_leg_curl",
              "sets": 2
            },
            {
              "slotId": "hip_abduction",
              "sets": 2
            },
            {
              "slotId": "standing_calf",
              "sets": 3
            }
          ]
        },
        {
          "id": "upper",
          "label": "上肢",
          "blocks": [
            {
              "slotId": "vertical_pull",
              "sets": 3
            },
            {
              "slotId": "straight_arm",
              "sets": 2
            },
            {
              "slotId": "lateral_raise",
              "sets": 4
            },
            {
              "slotId": "horizontal_press",
              "sets": 2
            },
            {
              "slotId": "incline_press",
              "sets": 2
            },
            {
              "slotId": "rear_fly",
              "sets": 2
            },
            {
              "slotId": "overhead_extension",
              "sets": 2
            }
          ]
        },
        {
          "id": "lower",
          "label": "下肢",
          "blocks": [
            {
              "slotId": "squat_pattern",
              "sets": 2
            },
            {
              "slotId": "hinge",
              "sets": 2
            },
            {
              "slotId": "seated_leg_curl",
              "sets": 2
            },
            {
              "slotId": "hip_abduction",
              "sets": 2
            },
            {
              "slotId": "standing_calf",
              "sets": 3
            }
          ]
        }
      ]
    },
    {
      "id": "six_day",
      "dayCount": 6,
      "days": [
        {
          "id": "push_a",
          "label": "推 A",
          "blocks": [
            {
              "slotId": "lateral_raise",
              "sets": 4
            },
            {
              "slotId": "horizontal_press",
              "sets": 3
            },
            {
              "slotId": "incline_press",
              "sets": 2
            },
            {
              "slotId": "overhead_extension",
              "sets": 3
            }
          ]
        },
        {
          "id": "pull_a",
          "label": "拉 A",
          "blocks": [
            {
              "slotId": "vertical_pull",
              "sets": 3
            },
            {
              "slotId": "straight_arm",
              "sets": 2
            },
            {
              "slotId": "horizontal_row",
              "sets": 2
            },
            {
              "slotId": "rear_fly",
              "sets": 2
            },
            {
              "slotId": "curl",
              "sets": 4
            }
          ]
        },
        {
          "id": "legs_a",
          "label": "腿 A",
          "blocks": [
            {
              "slotId": "squat_pattern",
              "sets": 4
            },
            {
              "slotId": "hinge",
              "sets": 3
            },
            {
              "slotId": "knee_extension",
              "sets": 2
            },
            {
              "slotId": "seated_leg_curl",
              "sets": 2
            },
            {
              "slotId": "hip_abduction",
              "sets": 2
            },
            {
              "slotId": "standing_calf",
              "sets": 3
            }
          ]
        },
        {
          "id": "push_b",
          "label": "推 B",
          "blocks": [
            {
              "slotId": "lateral_raise",
              "sets": 4
            },
            {
              "slotId": "incline_press",
              "sets": 3
            },
            {
              "slotId": "horizontal_press",
              "sets": 2
            },
            {
              "slotId": "overhead_extension",
              "sets": 2
            },
            {
              "slotId": "arms_down_extension",
              "sets": 3
            }
          ]
        },
        {
          "id": "pull_b",
          "label": "拉 B",
          "blocks": [
            {
              "slotId": "vertical_pull",
              "sets": 3
            },
            {
              "slotId": "straight_arm",
              "sets": 2
            },
            {
              "slotId": "horizontal_row",
              "sets": 2
            },
            {
              "slotId": "rear_fly",
              "sets": 2
            },
            {
              "slotId": "curl",
              "sets": 4
            }
          ]
        },
        {
          "id": "legs_b",
          "label": "腿 B",
          "blocks": [
            {
              "slotId": "squat_pattern",
              "sets": 4
            },
            {
              "slotId": "hinge",
              "sets": 3
            },
            {
              "slotId": "seated_leg_curl",
              "sets": 2
            },
            {
              "slotId": "hip_abduction",
              "sets": 2
            },
            {
              "slotId": "standing_calf",
              "sets": 3
            }
          ]
        }
      ]
    }
  ],
  "seedMovements": [
    {
      "id": "lat_pulldown",
      "categoryId": "shoulder_adduction_pull",
      "name": "高位下拉",
      "bias": "match"
    },
    {
      "id": "pullup",
      "categoryId": "shoulder_adduction_pull",
      "name": "引體向上",
      "bias": "match"
    },
    {
      "id": "assisted_pullup",
      "categoryId": "shoulder_adduction_pull",
      "name": "輔助引體",
      "bias": "match"
    },
    {
      "id": "close_grip_row",
      "categoryId": "close_elbow_pull",
      "name": "窄肘划船",
      "bias": "match"
    },
    {
      "id": "straight_arm_pulldown",
      "categoryId": "close_elbow_pull",
      "name": "直臂下壓",
      "bias": "match"
    },
    {
      "id": "single_arm_low_pulldown",
      "categoryId": "close_elbow_pull",
      "name": "單臂低位下拉",
      "bias": "match"
    },
    {
      "id": "dumbbell_lateral_raise",
      "categoryId": "shoulder_abduction",
      "name": "啞鈴側平舉",
      "bias": "match"
    },
    {
      "id": "cable_lateral_raise",
      "categoryId": "shoulder_abduction",
      "name": "纜繩側平舉",
      "bias": "match"
    },
    {
      "id": "machine_lateral_raise",
      "categoryId": "shoulder_abduction",
      "name": "器械側平舉",
      "bias": "match"
    },
    {
      "id": "reverse_pec_deck",
      "categoryId": "horizontal_abduction",
      "name": "反向飛鳥",
      "bias": "match"
    },
    {
      "id": "cable_reverse_fly",
      "categoryId": "horizontal_abduction",
      "name": "纜繩反向飛鳥",
      "bias": "match"
    },
    {
      "id": "bent_over_reverse_fly",
      "categoryId": "horizontal_abduction",
      "name": "俯身反向飛鳥",
      "bias": "match"
    },
    {
      "id": "barbell_bench",
      "categoryId": "flat_press",
      "name": "槓鈴臥推",
      "bias": "match"
    },
    {
      "id": "dumbbell_bench",
      "categoryId": "flat_press",
      "name": "啞鈴臥推",
      "bias": "match"
    },
    {
      "id": "machine_chest_press",
      "categoryId": "flat_press",
      "name": "器械平推",
      "bias": "match"
    },
    {
      "id": "incline_barbell_press",
      "categoryId": "incline_press",
      "name": "上斜槓鈴推",
      "bias": "match"
    },
    {
      "id": "incline_dumbbell_press",
      "categoryId": "incline_press",
      "name": "上斜啞鈴推",
      "bias": "match"
    },
    {
      "id": "incline_machine_press",
      "categoryId": "incline_press",
      "name": "器械上斜推",
      "bias": "match"
    },
    {
      "id": "chest_supported_row",
      "categoryId": "open_elbow_row",
      "name": "胸支撐划船",
      "bias": "match"
    },
    {
      "id": "machine_row",
      "categoryId": "open_elbow_row",
      "name": "器械划船",
      "bias": "match"
    },
    {
      "id": "cable_row",
      "categoryId": "open_elbow_row",
      "name": "纜繩划船",
      "bias": "match"
    },
    {
      "id": "cable_overhead_extension",
      "categoryId": "overhead_elbow_extension",
      "name": "纜繩過頭伸肘",
      "bias": "match"
    },
    {
      "id": "dumbbell_overhead_extension",
      "categoryId": "overhead_elbow_extension",
      "name": "啞鈴過頭伸肘",
      "bias": "match"
    },
    {
      "id": "machine_overhead_extension",
      "categoryId": "overhead_elbow_extension",
      "name": "器械過頭伸肘",
      "bias": "match"
    },
    {
      "id": "cable_pushdown",
      "categoryId": "arms_down_elbow_extension",
      "name": "繩索下壓",
      "bias": "match"
    },
    {
      "id": "skull_crusher",
      "categoryId": "arms_down_elbow_extension",
      "name": "槓鈴碎顱",
      "bias": "match"
    },
    {
      "id": "machine_pushdown",
      "categoryId": "arms_down_elbow_extension",
      "name": "器械下壓",
      "bias": "match"
    },
    {
      "id": "dumbbell_curl",
      "categoryId": "elbow_flexion",
      "name": "啞鈴彎舉",
      "bias": "match"
    },
    {
      "id": "cable_curl",
      "categoryId": "elbow_flexion",
      "name": "纜繩彎舉",
      "bias": "match"
    },
    {
      "id": "machine_curl",
      "categoryId": "elbow_flexion",
      "name": "器械彎舉",
      "bias": "match"
    },
    {
      "id": "hack_squat",
      "categoryId": "squat",
      "name": "駭客深蹲",
      "bias": "match"
    },
    {
      "id": "leg_press",
      "categoryId": "squat",
      "name": "腿推",
      "bias": "match"
    },
    {
      "id": "smith_squat",
      "categoryId": "squat",
      "name": "史密斯深蹲",
      "bias": "match"
    },
    {
      "id": "leg_extension",
      "categoryId": "knee_extension",
      "name": "腿伸",
      "bias": "match"
    },
    {
      "id": "single_leg_extension",
      "categoryId": "knee_extension",
      "name": "單腿伸",
      "bias": "match"
    },
    {
      "id": "machine_leg_extension",
      "categoryId": "knee_extension",
      "name": "器械腿伸",
      "bias": "match"
    },
    {
      "id": "romanian_deadlift",
      "categoryId": "hip_hinge",
      "name": "羅馬尼亞硬舉",
      "bias": "match"
    },
    {
      "id": "dumbbell_romanian_deadlift",
      "categoryId": "hip_hinge",
      "name": "啞鈴羅馬尼亞硬舉",
      "bias": "match"
    },
    {
      "id": "back_extension",
      "categoryId": "hip_hinge",
      "name": "背伸",
      "bias": "match"
    },
    {
      "id": "seated_leg_curl",
      "categoryId": "seated_knee_flexion",
      "name": "坐姿腿彎舉",
      "bias": "match"
    },
    {
      "id": "seated_leg_curl_unilateral",
      "categoryId": "seated_knee_flexion",
      "name": "單腿坐姿腿彎舉",
      "bias": "match"
    },
    {
      "id": "machine_seated_leg_curl",
      "categoryId": "seated_knee_flexion",
      "name": "器械坐姿腿彎舉",
      "bias": "match"
    },
    {
      "id": "lying_leg_curl",
      "categoryId": "seated_knee_flexion",
      "name": "臥姿腿彎舉",
      "bias": "shifted"
    },
    {
      "id": "standing_calf_raise",
      "categoryId": "standing_plantarflexion",
      "name": "站姿提踵",
      "bias": "match"
    },
    {
      "id": "leg_press_calf_raise",
      "categoryId": "standing_plantarflexion",
      "name": "腿推提踵",
      "bias": "match"
    },
    {
      "id": "donkey_calf_raise",
      "categoryId": "standing_plantarflexion",
      "name": "驢式提踵",
      "bias": "match"
    },
    {
      "id": "seated_calf_raise",
      "categoryId": "standing_plantarflexion",
      "name": "坐姿提踵",
      "bias": "shifted"
    },
    {
      "id": "machine_hip_abduction",
      "categoryId": "hip_abduction",
      "name": "器械髖外展",
      "bias": "match"
    },
    {
      "id": "cable_hip_abduction",
      "categoryId": "hip_abduction",
      "name": "纜繩髖外展",
      "bias": "match"
    },
    {
      "id": "side_lying_hip_abduction",
      "categoryId": "hip_abduction",
      "name": "側躺髖外展",
      "bias": "match"
    }
  ]
};
