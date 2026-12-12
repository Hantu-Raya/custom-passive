export const DEADLOCK_ITEMS = Object.freeze([
  {
    "id": "upgrade_extra_charge",
    "statsId": 3776945997,
    "category": "spirit",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Spirit/Cooldown & Charges",
      "Spirit/Spirit Power"
    ],
    "label": "Extra Charge",
    "description": "Adds one to your ability max <span class=\"highlight\">charges</span>.",
    "imagePath": "items/spirit/extra_charge.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/extra_charge_psd.webp"
  },
  {
    "id": "upgrade_improved_spirit",
    "statsId": 968099481,
    "category": "spirit",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Spirit/Spirit Power"
    ],
    "label": "Extra Spirit",
    "description": "",
    "imagePath": "items/spirit/extra_spirit.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/extra_spirit_psd.webp"
  },
  {
    "id": "upgrade_goose_egg",
    "statsId": 2462046703,
    "category": "spirit",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Misc/Active Items",
      "Mobility/Sprint"
    ],
    "label": "Golden Goose Egg",
    "description": "Gain <span class=\"highlight\">souls over time</span>, as long as you are alive.",
    "imagePath": "items/spirit/goose_egg.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/goose_egg_psd.webp"
  },
  {
    "id": "upgrade_magic_burst",
    "statsId": 1998374645,
    "category": "spirit",
    "tier": 1,
    "cost": 800,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Spirit/Spirit Damage"
    ],
    "label": "Mystic Burst",
    "description": "Charges up over time with {g:citadel_inline_attribute:'BonusSpiritDamage'}, causing abilities dealing more than <span class=\"highlight\">{s:MinimumDamage}</span> damage to deal additional damage.",
    "imagePath": "items/spirit/mystic_burst.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/mystic_burst_psd.webp"
  },
  {
    "id": "upgrade_magic_reach",
    "statsId": 754480263,
    "category": "spirit",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "imbue",
    "shopFilters": [
      "Misc/Imbue Items",
      "Spirit/Range"
    ],
    "label": "Mystic Expansion",
    "description": "Imbue an ability to increase its <span class=\"highlight\">range</span> and <span class=\"highlight\">effect radius</span>.",
    "imagePath": "items/spirit/mystic_reach.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/mystic_reach_psd.webp"
  },
  {
    "id": "upgrade_mystic_regeneration",
    "statsId": 1439347412,
    "category": "spirit",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Healing",
      "Defense/Regen"
    ],
    "label": "Mystic Regeneration",
    "description": "Dealing {g:citadel_inline_attribute:'SpiritDamage'} to enemy Heroes grants you Bonus {g:citadel_inline_attribute:'Regen'}. Stacks when dealing damage to different heroes.",
    "imagePath": "items/spirit/mystic_regen.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/mystic_regen_psd.webp"
  },
  {
    "id": "upgrade_withering_whip",
    "statsId": 2922054143,
    "category": "spirit",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Fire Rate Reduction",
      "Disruption/Physical Vulnerability",
      "Misc/Active Items",
      "Mobility/Sprint"
    ],
    "label": "Rusted Barrel",
    "description": "Target an enemy to reduce their <span class=\"highlight\">Fire Rate</span> and <span class=\"highlight\">Bullet Resistance</span>.",
    "imagePath": "items/spirit/rusted_barrel.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/rusted_barrel_psd.webp"
  },
  {
    "id": "upgrade_acolytes_glove",
    "statsId": 465043967,
    "category": "spirit",
    "tier": 1,
    "cost": 800,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Disruption/Spirit Vulnerability",
      "Physical/Melee",
      "Spirit/Spirit Damage"
    ],
    "label": "Spirit Strike",
    "description": "When you perform a <span class=\"highlight\">Light or Heavy Melee</span> attack against a hero, deal extra {g:citadel_inline_attribute:'SpiritDamage'} with the attack and reduce the target's <span class=\"highlight\">Spirit Resist</span>.<span class=\"diminish\"><br><br>Cooldown is {s:LightMeleeCooldownMult}x longer for Light Melee hits.</span>",
    "imagePath": "items/spirit/spirit_strike.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/spirit_strike_psd.webp"
  },
  {
    "id": "upgrade_arcane_surge",
    "statsId": 1150006784,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": true,
    "legacyRemoveWarning": true,
    "activationBadge": "",
    "shopFilters": [
      "Mobility/Jump/Dash/Slide",
      "Mobility/Stamina",
      "Spirit/Duration",
      "Spirit/Range",
      "Spirit/Spirit Power"
    ],
    "label": "Arcane Surge",
    "description": "After you <span class=\"highlight\">Dash-Jump</span>, the <span class=\"highlight\">next ability you use</span> within {s:ArcaneSurgeWindow}s will have bonus <span class=\"highlight\">Range, Duration,</span> and <span class=\"highlight\">Spirit Power</span>.",
    "imagePath": "items/spirit/arcane_surge.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/arcane_surge_psd.webp"
  },
  {
    "id": "upgrade_bullet_resist_shredder",
    "statsId": 2971868509,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Disruption/Physical Vulnerability",
      "Physical/Weapon Damage"
    ],
    "label": "Bullet Resist Shredder",
    "description": "Reduces <span class=\"highlight\">Bullet Resist</span> on enemies when you deal {g:citadel_inline_attribute:'SpiritDamage'}.",
    "imagePath": "items/spirit/bullet_resist_shredder.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/bullet_resist_shredder_psd.webp"
  },
  {
    "id": "upgrade_cold_front",
    "statsId": 1976391348,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Spirit Resistance",
      "Disruption/Slow",
      "Misc/Active Items",
      "Spirit/Spirit Damage"
    ],
    "label": "Cold Front",
    "description": "Release an expanding ice blast that deals {g:citadel_inline_attribute:'SpiritDamage'} and <span class=\"highlight\">Slows</span> targets it hits.",
    "imagePath": "items/spirit/cold_front.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/cold_front_psd.webp"
  },
  {
    "id": "upgrade_magic_tempo",
    "statsId": 380806748,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "imbue",
    "shopFilters": [
      "Misc/Imbue Items",
      "Spirit/Cooldown & Charges"
    ],
    "label": "Compress Cooldown",
    "description": "Imbue an ability to reduce its <span class=\"highlight\">Cooldown</span>.",
    "imagePath": "items/spirit/improved_cooldown.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/improved_cooldown_psd.webp"
  },
  {
    "id": "upgrade_arcane_extension",
    "statsId": 2951612397,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "imbue",
    "shopFilters": [
      "Misc/Imbue Items",
      "Spirit/Duration"
    ],
    "label": "Duration Extender",
    "description": "Imbue an ability to increase its <span class=\"highlight\">Duration</span>.",
    "imagePath": "items/spirit/duration_extender.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/duration_extender_psd.webp"
  },
  {
    "id": "upgrade_soaring_spirit",
    "statsId": 7409189,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Spirit/Spirit Power"
    ],
    "label": "Improved Spirit",
    "description": "",
    "imagePath": "items/spirit/improved_spirit.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/improved_spirit_psd.webp"
  },
  {
    "id": "upgrade_magic_slow",
    "statsId": 1102081447,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Slow",
      "Mobility/Sprint"
    ],
    "label": "Mystic Slow",
    "description": "When the target takes {g:citadel_inline_attribute:'SpiritDamage'}, they have their <span class=\"highlight\">Move Speed</span> reduced.",
    "imagePath": "items/spirit/mystic_slow.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/mystic_slow_psd.webp"
  },
  {
    "id": "upgrade_magic_vulnerability",
    "statsId": 2081037738,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Spirit Resistance",
      "Disruption/Spirit Vulnerability"
    ],
    "label": "Mystic Vulnerability",
    "description": "When an enemy takes {g:citadel_inline_attribute:'SpiritDamage'}, they have their {g:citadel_inline_attribute:'SpiritResist'} reduced.",
    "imagePath": "items/spirit/mystic_vulnerability.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/mystic_vulnerability_psd.webp"
  },
  {
    "id": "upgrade_quick_silver",
    "statsId": 84321454,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "imbue",
    "shopFilters": [
      "Misc/Imbue Items",
      "Physical/Ammo",
      "Physical/Fire Rate",
      "Spirit/Spirit Damage"
    ],
    "label": "Quicksilver Reload",
    "description": "Your imbued ability charges up over time with {g:citadel_inline_attribute:'BonusSpiritDamage'}, {g:citadel_inline_attribute:'BonusFireRate'}, and <span class=\"highlight\">reloads bullets</span> on use.",
    "imagePath": "items/spirit/quicksilver_reload.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/quicksilver_reload_psd.webp"
  },
  {
    "id": "upgrade_containment",
    "statsId": 1813726886,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Disruption/Slow",
      "Misc/Active Items",
      "Mobility/Sprint"
    ],
    "label": "Slowing Hex",
    "description": "<span class=\"highlight\">Slows movement</span> of enemy target. Also <span class=\"highlight\">Silences</span> their <span class=\"highlight\">movement-based items and abilities</span>.<br><span class=\"diminish\">Increases the target's gravity.<br>Does not affect target's stamina usage.</span>",
    "imagePath": "items/spirit/slowing_hex.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/slowing_hex_psd.webp"
  },
  {
    "id": "upgrade_spirit_sap",
    "statsId": 1219329868,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Spirit Damage Reduction",
      "Disruption/Spirit Vulnerability",
      "Misc/Active Items"
    ],
    "label": "Spirit Sap",
    "description": "Target an enemy to <span class=\"highlight\">reduce their Spirit Resist</span> and <span class=\"highlight\">Spirit Power</span>.",
    "imagePath": "items/spirit/spirit_sap.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/spirit_sap_psd.webp"
  },
  {
    "id": "upgrade_suppressor",
    "statsId": 1925087134,
    "category": "spirit",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Disruption/Fire Rate Reduction",
      "Spirit/Spirit Power"
    ],
    "label": "Suppressor",
    "description": "When you deal {g:citadel_inline_attribute:'SpiritDamage'} to enemies, you also reduce their <span class=\"highlight\">Fire Rate</span>.",
    "imagePath": "items/spirit/suppressor.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/suppressor_psd.webp"
  },
  {
    "id": "upgrade_rupture",
    "statsId": 3144988365,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Anti-Healing",
      "Misc/Active Items",
      "Spirit/Health % Damage",
      "Spirit/Spirit Power"
    ],
    "label": "Decay",
    "description": "Inflict <span class=\"highlight\">damage over time</span> to a target, dealing damage based on their current health.<br>Decay's damage is non-lethal and does not apply item procs.",
    "imagePath": "items/spirit/decay.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/decay_psd.webp"
  },
  {
    "id": "upgrade_greater_withering_whip",
    "statsId": 2061878743,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Disarm",
      "Disruption/Physical Vulnerability",
      "Misc/Active Items",
      "Mobility/Sprint"
    ],
    "label": "Disarming Hex",
    "description": "<span class=\"highlight\">Disarms</span> enemy target and reduces their <span class=\"highlight\">Bullet Resist</span>.",
    "imagePath": "items/spirit/disarming_hex.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/disarming_hex_psd.webp"
  },
  {
    "id": "upgrade_tech_range",
    "statsId": 1193964439,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "imbue",
    "shopFilters": [
      "Defense/Spirit Resistance",
      "Spirit/Range"
    ],
    "label": "Greater Expansion",
    "description": "Increases the <span class=\"highlight\">range</span> and <span class=\"highlight\">effect radius</span> of your abilities and items.",
    "imagePath": "items/spirit/greater_expansion.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/greater_expansion_psd.webp"
  },
  {
    "id": "upgrade_target_stun",
    "statsId": 1254091416,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Stun",
      "Misc/Active Items",
      "Spirit/Range"
    ],
    "label": "Knockdown",
    "description": "Apply a <span class=\"highlight\">Stun</span> after <span class=\"highlight\">{s:StunDelay}s</span>. Stun duration is increased against <span class=\"highlight\">airborne</span> targets.<br><br><span class=\"diminish\">Increases the target's gravity for the duration of the stun.</span>",
    "imagePath": "items/spirit/knockdown.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/knockdown_psd.webp"
  },
  {
    "id": "upgrade_resonant_healing",
    "statsId": 2947183272,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Healing",
      "Defense/Regen",
      "Mobility/Move Speed"
    ],
    "label": "Radiant Regeneration",
    "description": "While in-combat, <span class=\"highlight\">Heal</span> and gain bonus <span class=\"highlight\">Movement Speed</span> for a short duration when you cast an ability.",
    "imagePath": "items/spirit/radiant_regeneration.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/radiant_regeneration_psd.webp"
  },
  {
    "id": "upgrade_rapid_recharge",
    "statsId": 787198704,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Spirit/Cooldown & Charges",
      "Spirit/Spirit Power"
    ],
    "label": "Rapid Recharge",
    "description": "",
    "imagePath": "items/spirit/rapid_recharge.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/rapid_recharge_psd.webp"
  },
  {
    "id": "upgrade_targeted_silence",
    "statsId": 619484391,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Silence",
      "Misc/Active Items",
      "Spirit/Spirit Damage"
    ],
    "label": "Silence Wave",
    "description": "Launch an expanding projectile which <span class=\"highlight\">Silences</span> enemies for a short duration and deals impact damage. <br><br><span class=\"diminish\">Silence does not interrupt channeling abilities.</span>",
    "imagePath": "items/spirit/silence_glyph.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/silence_glyph_psd.webp"
  },
  {
    "id": "upgrade_spirit_snatch",
    "statsId": 3190916303,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Spirit Resistance",
      "Disruption/Spirit Damage Reduction",
      "Disruption/Spirit Vulnerability",
      "Physical/Melee",
      "Spirit/Spirit Damage",
      "Spirit/Spirit Power"
    ],
    "label": "Spirit Snatch",
    "description": "When you perform a <span class=\"highlight\">Light or Heavy Melee</span> attack against a hero, the attack deals extra {g:citadel_inline_attribute:'SpiritDamage'} and steals <span class=\"highlight\">Spirit Resist</span> and <span class=\"highlight\">Spirit Power</span>.<span class=\"diminish\"><br><br>Effects are reduced by {s:LightMeleeReduction}% for Light Melee hits.</span>",
    "imagePath": "items/spirit/spirit_snatch.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/spirit_snatch_psd.webp"
  },
  {
    "id": "upgrade_cooldown_reduction",
    "statsId": 3261353684,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Spirit/Cooldown & Charges"
    ],
    "label": "Superior Cooldown",
    "description": "Reduces the <span class=\"highlight\">Cooldown</span> of your abilities.",
    "imagePath": "items/spirit/superior_cooldown.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/superior_cooldown_psd.webp"
  },
  {
    "id": "upgrade_imbued_duration_extender",
    "statsId": 2717651715,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "imbue",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Spirit/Duration"
    ],
    "label": "Superior Duration",
    "description": "Increases the <span class=\"highlight\">duration</span> of your abilities and items.",
    "imagePath": "items/spirit/superior_duration.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/superior_duration_psd.webp"
  },
  {
    "id": "upgrade_magic_storm",
    "statsId": 1292979587,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "imbue",
    "shopFilters": [
      "Misc/Imbue Items",
      "Mobility/Move Speed",
      "Physical/Fire Rate",
      "Spirit/Spirit Power"
    ],
    "label": "Surge of Power",
    "description": "Imbue an ability with <span class=\"highlight\">permanent Spirit Power</span>. When that ability is used, gain bonus <span class=\"highlight\">Move Speed</span> and maintain full speed while attacking.",
    "imagePath": "items/spirit/surge_of_power.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/surge_of_power_psd.webp"
  },
  {
    "id": "upgrade_magic_shock",
    "statsId": 2121044373,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Spirit/Health % Damage",
      "Spirit/Spirit Damage"
    ],
    "label": "Tankbuster",
    "description": "Charges up over time with {g:citadel_inline_attribute:'BonusSpiritDamage'}, causing abilities dealing more than <span class=\"highlight\">{s:MinimumDamage}</span> damage to deal additional damage. <span class=\"highlight\">Ignores Spirit Resistance.</span>",
    "imagePath": "items/spirit/tankbuster.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/tankbuster_psd.webp"
  },
  {
    "id": "upgrade_tech_damage_pulse",
    "statsId": 395944548,
    "category": "spirit",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Melee Resistance",
      "Spirit/Spirit Damage"
    ],
    "label": "Torment Pulse",
    "description": "Periodically deals {g:citadel_inline_attribute:'SpiritDamage'} to the closest two enemies nearby.",
    "imagePath": "items/spirit/torment_pulse.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/torment_pulse_psd.webp"
  },
  {
    "id": "upgrade_arctic_blast",
    "statsId": 3812615317,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Spirit Resistance",
      "Disruption/Immobilize",
      "Disruption/Slow",
      "Misc/Active Items",
      "Spirit/Spirit Damage"
    ],
    "label": "Arctic Blast",
    "description": "Release an expanding ice blast that deals {g:citadel_inline_attribute:'SpiritDamage'}, <span class=\"highlight\">Freezing</span> and then <span class=\"highlight\">Slowing</span> targets it hits.<br><br>Slowed targets have their <span class=\"highlight\">stamina regen frozen</span>",
    "imagePath": "items/spirit/arctic_blast.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/arctic_blast_psd.webp"
  },
  {
    "id": "upgrade_boundless_spirit",
    "statsId": 2519598785,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Out of Combat Regen",
      "Spirit/Spirit Power"
    ],
    "label": "Boundless Spirit",
    "description": "",
    "imagePath": "items/spirit/boundless_spirit.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/boundless_spirit_psd.webp"
  },
  {
    "id": "upgrade_glitch",
    "statsId": 2617435668,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Disruption/Curse",
      "Disruption/Disarm",
      "Disruption/Silence",
      "Misc/Active Items"
    ],
    "label": "Cursed Relic",
    "description": "Curses an enemy - <span class=\"highlight\">interrupting, Silencing, Disarming</span>, and <span class=\"highlight\">preventing item usage</span>. <span class=\"highlight\">Removes all non-ultimate buffs</span>.<br><br>Your own <span class=\"highlight\">Damage Output</span> is reduced for the duration.",
    "imagePath": "items/spirit/curse.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/curse_psd.webp"
  },
  {
    "id": "upgrade_ability_power_shard",
    "statsId": 630839635,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "imbue",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Defense/Spirit Resistance",
      "Misc/Active Items",
      "Misc/Imbue Items"
    ],
    "label": "Echo Shard",
    "description": "",
    "imagePath": "items/spirit/echo_shard.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/echo_shard_psd.webp"
  },
  {
    "id": "upgrade_escalating_exposure",
    "statsId": 3005970438,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Spirit Resistance",
      "Disruption/Spirit Vulnerability"
    ],
    "label": "Escalating Exposure",
    "description": "Dealing {g:citadel_inline_attribute:'SpiritDamage'} applies a stacking <span class=\"highlight\">Spirit Amp</span> that increases your {g:citadel_inline_attribute:'SpiritDamage'} to the target.",
    "imagePath": "items/spirit/escalating_exposure.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/escalating_exposure_psd.webp"
  },
  {
    "id": "upgrade_self_bubble",
    "statsId": 2533252781,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Anti-CC",
      "Defense/Invulnerability",
      "Defense/Spirit Resistance",
      "Misc/Active Items",
      "Mobility/Move Speed",
      "Spirit/Spirit Power"
    ],
    "label": "Ethereal Shift",
    "description": "Instantly enter a void state and become Invulnerable for a short duration.",
    "imagePath": "items/spirit/ethereal_shift.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/ethereal_shift_psd.webp"
  },
  {
    "id": "upgrade_focus_lens",
    "statsId": 2142980412,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Disruption/Silence",
      "Disruption/Spirit Damage Reduction",
      "Disruption/Spirit Vulnerability",
      "Misc/Active Items",
      "Physical/Fire Rate"
    ],
    "label": "Focus Lens",
    "description": "Target an enemy to <span class=\"highlight\">Silence</span> them. A portion of <span class=\"highlight\">all damage dealt</span> during the silence gets applied to the target when the silence wears off.",
    "imagePath": "items/spirit/focus_lens.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/focus_lens_psd.webp"
  },
  {
    "id": "upgrade_ultimate_burst",
    "statsId": 493591231,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": true,
    "legacyRemoveWarning": true,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Slow",
      "Disruption/Stun",
      "Mobility/Sprint",
      "Spirit/Spirit Damage"
    ],
    "label": "Lightning Scroll",
    "description": "Damage from your ultimate applies a {g:citadel_inline_attribute:'Stun'} and deals {g:citadel_inline_attribute:'BonusSpiritDamage'} after a short delay.</span>",
    "imagePath": "items/spirit/lightning_scroll.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/lightning_scroll_psd.webp"
  },
  {
    "id": "upgrade_magic_carpet",
    "statsId": 2800629741,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Misc/Active Items",
      "Mobility/Jump/Dash/Slide",
      "Mobility/Move Speed",
      "Spirit/Duration",
      "Spirit/Spirit Power"
    ],
    "label": "Magic Carpet",
    "description": "Summon a Magic Carpet that will <span class=\"highlight\">fly</span> you away. While flying you are immune to slows and doing any action will dismiss the carpet. <span class=\"diminish\"><br>Cannot use abilities while the carpet is being summoned.</span>",
    "imagePath": "items/spirit/magic_carpet.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/magic_carpet_psd.webp"
  },
  {
    "id": "upgrade_ethereal_bullets",
    "statsId": 3919289022,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "imbue",
    "shopFilters": [
      "Misc/Imbue Items",
      "Physical/Ammo",
      "Physical/Fire Rate",
      "Spirit/Spirit Damage",
      "Spirit/Spirit Power"
    ],
    "label": "Mercurial Magnum",
    "description": "Your imbued ability charges up over time with {g:citadel_inline_attribute:'BonusSpiritDamage'}, {g:citadel_inline_attribute:'BonusFireRate'}, and <span class=\"highlight\">reloads bullets</span> on use. Until your next reload, your <span class=\"highlight\">bullets deal {g:citadel_inline_attribute:'BonusSpiritDamage'}</span> based on your Spirit Power.",
    "imagePath": "items/spirit/mercurial_magnum.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/mercurial_magnum_psd.webp"
  },
  {
    "id": "upgrade_mystic_reverb",
    "statsId": 3577481646,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "imbue",
    "shopFilters": [
      "Defense/Lifesteal",
      "Disruption/Slow",
      "Misc/Imbue Items",
      "Spirit/Spirit Damage"
    ],
    "label": "Mystic Reverb",
    "description": "",
    "imagePath": "items/spirit/mystic_reverb.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/mystic_reverb_psd.webp"
  },
  {
    "id": "upgrade_ability_refresher",
    "statsId": 677738769,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Misc/Active Items"
    ],
    "label": "Refresher",
    "description": "<span class=\"highlight\">Reset the cooldown</span> of all your abilities and <span class=\"highlight\">restore all your charges</span>.",
    "imagePath": "items/spirit/refresher.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/refresher_psd.webp"
  },
  {
    "id": "upgrade_discord",
    "statsId": 2417568017,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Debuff Resistance",
      "Defense/HP",
      "Defense/Spirit Resistance",
      "Misc/Active Items",
      "Spirit/Health % Damage"
    ],
    "label": "Scourge",
    "description": "Apply <span class=\"highlight\">Spirit Resist</span>, <span class=\"highlight\">Debuff Resist</span> and an aura on a friendly target that deals <span class=\"highlight\">{g:citadel_inline_attribute:'SpiritIcon'}damage</span> to enemies proportional to their max health. Existing debuffs on the target are reduced.<br>Can be self cast.",
    "imagePath": "items/spirit/scourge.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/scourge_psd.webp"
  },
  {
    "id": "upgrade_spirit_burn",
    "statsId": 343572757,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Disruption/Anti-Healing",
      "Spirit/Range",
      "Spirit/Spirit Damage"
    ],
    "label": "Spirit Burn",
    "description": "Dealing significant {g:citadel_inline_attribute:'SpiritDamage'} to an enemy within {s:DamageThresholdDuration}s causes an explosion dealing damage and a burn to that enemy. While burning, enemies take damage over time and receive reduced healing.<br><span class=\"diminish\">The cooldown is per enemy, so each target can only be burned once per cooldown. Deals half-damage on non-heroes.</span>",
    "imagePath": "items/spirit/spirit_burn.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/spirit_burn_psd.webp"
  },
  {
    "id": "upgrade_transcendent_cooldown",
    "statsId": 915014646,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Spirit/Cooldown & Charges"
    ],
    "label": "Transcendent Cooldown",
    "description": "Reduces the <span class=\"highlight\">Cooldown</span> of your abilities and items.",
    "imagePath": "items/spirit/transcendent_cooldown.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/transcendent_cooldown_psd.webp"
  },
  {
    "id": "upgrade_aoe_root",
    "statsId": 1152158042,
    "category": "spirit",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Disruption/Immobilize",
      "Disruption/Slow",
      "Misc/Active Items",
      "Mobility/Sprint",
      "Spirit/Range"
    ],
    "label": "Vortex Web",
    "description": "",
    "imagePath": "items/spirit/vortex_web.png",
    "iconUrl": "assets/deadlock/panorama/images/items/spirit/vortex_web_psd.webp"
  },
  {
    "id": "upgrade_health",
    "statsId": 3633614685,
    "category": "vitality",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP"
    ],
    "label": "Extra Health",
    "description": "",
    "imagePath": "items/vitality/extra_health.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/extra_health_psd.webp"
  },
  {
    "id": "upgrade_endurance",
    "statsId": 2829638276,
    "category": "vitality",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Defense/Regen"
    ],
    "label": "Extra Regen",
    "description": "",
    "imagePath": "items/vitality/extra_regen.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/extra_regen_psd.webp"
  },
  {
    "id": "upgrade_improved_stamina",
    "statsId": 4139877411,
    "category": "vitality",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Mobility/Stamina"
    ],
    "label": "Extra Stamina",
    "description": "",
    "imagePath": "items/vitality/extra_stamina.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/extra_stamina_psd.webp"
  },
  {
    "id": "upgrade_grit",
    "statsId": 1672893796,
    "category": "vitality",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Barrier",
      "Defense/Out of Combat Regen",
      "Misc/Active Items"
    ],
    "label": "Grit",
    "description": "Gain a <span class=\"highlight\">Barrier</span> for a short duration.",
    "imagePath": "items/vitality/grit.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/grit_psd.webp"
  },
  {
    "id": "upgrade_health_stimpak",
    "statsId": 1710079648,
    "category": "vitality",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Healing",
      "Defense/Regen",
      "Misc/Active Items",
      "Mobility/Sprint"
    ],
    "label": "Healing Rite",
    "description": "Grant <span class=\"highlight\">Regen</span> and <span class=\"highlight\">Sprint Speed</span> to the target. Gets dispelled if you take damage from enemy players or objectives. Can be self-cast.",
    "imagePath": "items/vitality/healing_rite.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/healing_rite_psd.webp"
  },
  {
    "id": "upgrade_lifestrike_gauntlets",
    "statsId": 1437614329,
    "category": "vitality",
    "tier": 1,
    "cost": 800,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Lifesteal",
      "Physical/Melee"
    ],
    "label": "Melee Lifesteal",
    "description": "Your next <span class=\"highlight\">Melee</span> attack <span class=\"highlight\">heals you</span>. <span class=\"diminish\"><br><br>This heal is {s:NonHeroHealPct}% effective vs non-heroes. <br>Cooldown is {s:LightMeleeCooldownMult}x as long for Light Melee hits.</span>",
    "imagePath": "items/vitality/melee_lifesteal.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/melee_lifesteal_psd.webp"
  },
  {
    "id": "upgrade_melee_rebuttal",
    "statsId": 4204808176,
    "category": "vitality",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Healing",
      "Defense/Melee Resistance"
    ],
    "label": "Rebuttal",
    "description": "On a successful <span class=\"highlight\">Parry</span> against an enemy Hero, <span class=\"highlight\">Heal</span> yourself for the damage parried and returns that damage to the target, and temporarily gain increased <span class=\"highlight\">damage.</span>",
    "imagePath": "items/vitality/rebuttal.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/rebuttal_psd.webp"
  },
  {
    "id": "upgrade_sprint_booster",
    "statsId": 3399065363,
    "category": "vitality",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Mobility/Sprint"
    ],
    "label": "Sprint Boots",
    "description": "",
    "imagePath": "items/vitality/sprint_boots.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/sprint_boots_psd.webp"
  },
  {
    "id": "upgrade_regenerating_bullet_shield",
    "statsId": 1235347618,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": true,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Defense/Physical Resistance",
      "Physical/Fire Rate",
      "Physical/Weapon Damage"
    ],
    "label": "Battle Vest",
    "description": "While you are <span class=\"highlight\">above {s:LifeThreshold}% health</span>, gain <span class=\"highlight\">{g:citadel_inline_attribute:'WeaponDamage'}</span> and <span class=\"highlight\">{g:citadel_inline_attribute:'BonusFireRate'}</span>.",
    "imagePath": "items/vitality/battle_vest.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/battle_vest_psd.webp"
  },
  {
    "id": "upgrade_vampire",
    "statsId": 499683006,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Lifesteal",
      "Physical/Weapon Damage"
    ],
    "label": "Bullet Lifesteal",
    "description": "",
    "imagePath": "items/vitality/bullet_lifesteal.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/bullet_lifesteal_psd.webp"
  },
  {
    "id": "upgrade_debuff_reducer",
    "statsId": 1047818222,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Debuff Resistance",
      "Defense/HP"
    ],
    "label": "Debuff Reducer",
    "description": "Reduces the <span class=\"highlight\">duration</span> of all negative effects applied to you.",
    "imagePath": "items/vitality/debuff_reducer.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/debuff_reducer_psd.webp"
  },
  {
    "id": "upgrade_magic_shield",
    "statsId": 3970837787,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": true,
    "legacyRemoveWarning": true,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Defense/Spirit Resistance",
      "Spirit/Cooldown & Charges",
      "Spirit/Spirit Power"
    ],
    "label": "Enchanter's Emblem",
    "description": "While you are <span class=\"highlight\">above {s:LifeThreshold}% health</span>, gain bonus <span class=\"highlight\">{g:citadel_inline_attribute:'Spirit'}</span> and <span class=\"highlight\">Cooldown Reduction</span>.",
    "imagePath": "items/vitality/enchanters_emblem.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/enchanters_emblem_psd.webp"
  },
  {
    "id": "upgrade_cardio_calibrator",
    "statsId": 2447176615,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Defense/Slow Resistance",
      "Mobility/Move Speed"
    ],
    "label": "Enduring Speed",
    "description": "Reduces the effect of enemy <span class=\"highlight\">Move Speed</span> penalties.",
    "imagePath": "items/vitality/enduring_speed.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/enduring_speed_psd.webp"
  },
  {
    "id": "upgrade_guardian_ward",
    "statsId": 857669956,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Barrier",
      "Defense/Out of Combat Regen",
      "Misc/Active Items",
      "Mobility/Move Speed",
      "Spirit/Range"
    ],
    "label": "Guardian Ward",
    "description": "Provide the target with a <span class=\"highlight\">Barrier</span> and temporary <span class=\"highlight\">Move Speed</span>. <span class=\"diminish\"><br>Can be self-cast.<br>Cooldown is reduced by half when cast on someone else.</span>",
    "imagePath": "items/vitality/guardian_ward.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/guardian_ward_psd.webp"
  },
  {
    "id": "upgrade_healbane",
    "statsId": 2603935618,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Healing",
      "Disruption/Anti-Healing",
      "Spirit/Spirit Power"
    ],
    "label": "Healbane",
    "description": "Your {g:citadel_inline_attribute:'SpiritDamage'} reduces the enemy's <span class=\"highlight\">Incoming Healing</span>. If an enemy hero dies under this effect, you receive a large heal.",
    "imagePath": "items/vitality/healbane.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/healbane_psd.webp"
  },
  {
    "id": "upgrade_healing_booster",
    "statsId": 2566692615,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Healing",
      "Defense/Out of Combat Regen"
    ],
    "label": "Healing Booster",
    "description": "Increases the effectiveness of your <span class=\"highlight\">healing</span>.",
    "imagePath": "items/vitality/healing_booster.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/healing_booster_psd.webp"
  },
  {
    "id": "upgrade_vex_barrier",
    "statsId": 1644605047,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Anti-CC",
      "Defense/Barrier",
      "Defense/Out of Combat Regen"
    ],
    "label": "Reactive Barrier",
    "description": "Gain a <span class=\"highlight\">Barrier</span> when you are <span class=\"highlight\">Stunned, Chained, Immobilized, Slept or Silenced</span>.",
    "imagePath": "items/vitality/reactive_barrier.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/reactive_barrier_psd.webp"
  },
  {
    "id": "upgrade_restorative_locket",
    "statsId": 2059712766,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Healing",
      "Defense/Spirit Resistance",
      "Misc/Active Items",
      "Mobility/Stamina"
    ],
    "label": "Restorative Locket",
    "description": "",
    "imagePath": "items/vitality/restorative_locket.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/restorative_locket_psd.webp"
  },
  {
    "id": "upgrade_return_fire",
    "statsId": 3361075077,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Misc/Active Items"
    ],
    "label": "Return Fire",
    "description": "Automatically <span class=\"highlight\">fire a bullet</span> towards any attacker who damages you with their abilities or weapon.",
    "imagePath": "items/vitality/return_fire.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/return_fire_psd.webp"
  },
  {
    "id": "upgrade_health_stealing_magic",
    "statsId": 876563814,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Lifesteal",
      "Spirit/Spirit Power"
    ],
    "label": "Spirit Lifesteal",
    "description": "",
    "imagePath": "items/vitality/spirit_lifesteal.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/spirit_lifesteal_psd.webp"
  },
  {
    "id": "upgrade_spirit_bubble",
    "statsId": 112198670,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Barrier",
      "Defense/Out of Combat Regen",
      "Defense/Physical Resistance",
      "Defense/Spirit Resistance"
    ],
    "label": "Spirit Shielding",
    "description": "Gain a <span class=\"highlight\">Barrier</span> whenever you take significant {g:citadel_inline_attribute:'SpiritDamage'} from enemy Heroes in a small time frame.",
    "imagePath": "items/vitality/spirit_shielding.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/spirit_shielding_psd.webp"
  },
  {
    "id": "upgrade_trophy_collector",
    "statsId": 3074274290,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Mobility/Sprint",
      "Spirit/Range"
    ],
    "label": "Trophy Collector",
    "description": "Whenever you score an <span class=\"highlight\">assist or kill</span>, gain extra <span class=\"highlight\">sprint</span>, <span class=\"highlight\">ability range</span> and <span class=\"highlight\">passive soul generation</span>. This effect stacks and persists through death.",
    "imagePath": "items/vitality/trophy_collector.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/trophy_collector_psd.webp"
  },
  {
    "id": "upgrade_weapon_shielding",
    "statsId": 805079544,
    "category": "vitality",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Barrier",
      "Defense/Out of Combat Regen",
      "Defense/Physical Resistance"
    ],
    "label": "Weapon Shielding",
    "description": "Gain a <span class=\"highlight\">Barrier</span> whenever you take significant {g:citadel_inline_attribute:'WeaponDamage'} from enemy Heroes in a small time frame.",
    "imagePath": "items/vitality/weapon_shielding.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/weapon_shielding_psd.webp"
  },
  {
    "id": "upgrade_improved_bullet_armor",
    "statsId": 3140772621,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Defense/Physical Resistance"
    ],
    "label": "Bullet Resilience",
    "description": "When below <span class=\"highlight\">{s:HealthThreshold}% health</span>, gain additional <span class=\"highlight\">Bullet Resist</span>.",
    "imagePath": "items/vitality/bullet_resilience.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/bullet_resilience_psd.webp"
  },
  {
    "id": "upgrade_counterspell",
    "statsId": 1414025773,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Anti-CC",
      "Defense/HP",
      "Defense/Healing",
      "Mobility/Move Speed",
      "Spirit/Spirit Power"
    ],
    "label": "Counterspell",
    "description": "Your next parry <span class=\"highlight\">protects you from the damage and effects of enemy abilities and items</span>. On a successful spell parry {g:citadel_inline_attribute:'Heal'} and gain {g:citadel_inline_attribute:'MoveSpeed'} and {g:citadel_inline_attribute:'Spirit'}.",
    "imagePath": "items/vitality/counterspell.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/counterspell_psd.webp"
  },
  {
    "id": "upgrade_reduce_debuff_duration",
    "statsId": 3731635960,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Debuff Resistance",
      "Defense/Healing",
      "Defense/Spirit Resistance",
      "Misc/Active Items",
      "Mobility/Move Speed"
    ],
    "label": "Dispel Magic",
    "description": "",
    "imagePath": "items/vitality/debuff_remover.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/debuff_remover_psd.webp"
  },
  {
    "id": "upgrade_chonky",
    "statsId": 3585132399,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": true,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Out of Combat Regen",
      "Mobility/Move Speed"
    ],
    "label": "Fortitude",
    "description": "After not taking damage for a period, gain health regen.",
    "imagePath": "items/vitality/fortitude.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/fortitude_psd.webp"
  },
  {
    "id": "upgrade_fury_trance",
    "statsId": 1409190604,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Defense/Lifesteal",
      "Defense/Spirit Resistance",
      "Misc/Active Items",
      "Mobility/Move Speed",
      "Physical/Fire Rate",
      "Physical/Weapon Damage"
    ],
    "label": "Fury Trance",
    "description": "",
    "imagePath": "items/vitality/fury_trance.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/fury_trance_psd.webp"
  },
  {
    "id": "upgrade_health_nova",
    "statsId": 2956256701,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Healing",
      "Misc/Active Items",
      "Spirit/Range",
      "Spirit/Spirit Power"
    ],
    "label": "Healing Nova",
    "description": "<span class=\"highlight\">Heal</span> yourself and nearby allies.",
    "imagePath": "items/vitality/healing_nova.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/healing_nova_psd.webp"
  },
  {
    "id": "upgrade_boxing_glove",
    "statsId": 1252627263,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Lifesteal",
      "Disruption/Slow",
      "Physical/Melee"
    ],
    "label": "Lifestrike",
    "description": "Your <span class=\"highlight\">Melee Attack</span> applies <span class=\"highlight\">Movement Slow</span> and <span class=\"highlight\">heals you</span> for a percentage of the <span class=\"highlight\">Melee Damage</span> dealt plus a fixed amount. <span class=\"diminish\"><br><br>This heal is {s:NonHeroHealPct}% effective vs non-heroes. <br>Cooldown is {s:LightMeleeCooldownMult}x as long for Light Melee hits.</span>",
    "imagePath": "items/vitality/lifestrike.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/lifestrike_psd.webp"
  },
  {
    "id": "upgrade_rocket_booster",
    "statsId": 600033864,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Barrier",
      "Misc/Active Items",
      "Mobility/Jump/Dash/Slide"
    ],
    "label": "Majestic Leap",
    "description": "<span class=\"highlight\">Launch yourself</span> high into the air and grant yourself a <span class=\"highlight\">Barrier</span>. While in the air, you can use the active again to drop down faster.<br><br><span class=\"diminish\">Cannot be used for {s:InterruptCooldown}s if attacked by enemy Hero.</span>",
    "imagePath": "items/vitality/majestic_leap.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/majestic_leap_psd.webp"
  },
  {
    "id": "upgrade_metal_skin",
    "statsId": 1378931225,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Misc/Active Items"
    ],
    "label": "Metal Skin",
    "description": "Become <span class=\"highlight\">immune to bullets</span>.",
    "imagePath": "items/vitality/metal_skin.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/metal_skin_psd.webp"
  },
  {
    "id": "upgrade_rescue_beam",
    "statsId": 1804594021,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Healing",
      "Misc/Active Items",
      "Mobility/Sprint",
      "Spirit/Range"
    ],
    "label": "Rescue Beam",
    "description": "<span class=\"highlight\">Heals</span> a target allied hero and yourself for a percentage of <span class=\"highlight\">Max Health</span>. Once while healing, you can <span class=\"highlight\">Pull</span> the target towards you. Can be self-cast.",
    "imagePath": "items/vitality/rescue_beam.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/rescue_beam_psd.webp"
  },
  {
    "id": "upgrade_tech_purge",
    "statsId": 2163598980,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Defense/Spirit Resistance"
    ],
    "label": "Spirit Resilience",
    "description": "When below <span class=\"highlight\">{s:HealthThreshold}% health</span>, gain additional Spirit Resist.",
    "imagePath": "items/vitality/spirit_resilience.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/spirit_resilience_psd.webp"
  },
  {
    "id": "upgrade_superior_stamina",
    "statsId": 334300056,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Mobility/Jump/Dash/Slide",
      "Mobility/Stamina"
    ],
    "label": "Stamina Mastery",
    "description": "",
    "imagePath": "items/vitality/stamina_mastery.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/stamina_mastery_psd.webp"
  },
  {
    "id": "upgrade_veil_walker",
    "statsId": 865958998,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Healing",
      "Mobility/Move Speed",
      "Mobility/Stealth",
      "Spirit/Spirit Power"
    ],
    "label": "Veil Walker",
    "description": "Walking through a <span class=\"highlight\">cosmic veil</span> grants you <span class=\"highlight\">Stealth</span>, <span class=\"highlight\">Heal</span> and increased <span class=\"highlight\">Move Speed</span>.",
    "imagePath": "items/vitality/veil_walker.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/veil_walker_psd.webp"
  },
  {
    "id": "upgrade_warp_stone",
    "statsId": 3270001687,
    "category": "vitality",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Misc/Active Items",
      "Mobility/Teleport"
    ],
    "label": "Warp Stone",
    "description": "<span class=\"highlight\">Teleport</span> straight ahead, gaining <span class=\"highlight\">Bullet Resist</span>.",
    "imagePath": "items/vitality/warp_stone.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/warp_stone_psd.webp"
  },
  {
    "id": "upgrade_cheat_death",
    "statsId": 3361811174,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Debuff Resistance",
      "Defense/HP",
      "Defense/Invulnerability",
      "Defense/Physical Resistance"
    ],
    "label": "Cheat Death",
    "description": "",
    "imagePath": "items/vitality/cheat_death.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/cheat_death_psd.webp"
  },
  {
    "id": "upgrade_colossus",
    "statsId": 2407781327,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Defense/Physical Resistance",
      "Defense/Spirit Resistance",
      "Disruption/Slow",
      "Misc/Active Items",
      "Physical/Melee",
      "Physical/Weapon Damage"
    ],
    "label": "Colossus",
    "description": "Grow <span class=\"highlight\">larger in size</span>, gaining {g:citadel_inline_attribute:'BulletResist'}, {g:citadel_inline_attribute:'SpiritResist'}, and {g:citadel_inline_attribute:'MeleeDamage'}. <br><br>Nearby enemies suffer from {g:citadel_inline_attribute:'Slow'} and have reduced <span class=\"highlight\">dash speed</span>.",
    "imagePath": "items/vitality/colossus.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/colossus_psd.webp"
  },
  {
    "id": "upgrade_divine_barrier",
    "statsId": 1662311306,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Barrier",
      "Defense/Debuff Resistance",
      "Defense/Out of Combat Regen",
      "Misc/Active Items",
      "Mobility/Move Speed",
      "Spirit/Range"
    ],
    "label": "Divine Barrier",
    "description": "<span class=\"highlight\">Remove all non-stun debuffs</span> from the target and provide them with a <span class=\"highlight\">Barrier</span> and <span class=\"highlight\">Move Speed</span>. <span class=\"diminish\"><br>Can be self-cast. Cooldown is reduced by half when cast on someone else.</span>",
    "imagePath": "items/vitality/divine_barrier.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/divine_barrier_psd.webp"
  },
  {
    "id": "upgrade_diviners_kevlar",
    "statsId": 2820116164,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Barrier",
      "Spirit/Cooldown & Charges",
      "Spirit/Duration",
      "Spirit/Spirit Power"
    ],
    "label": "Diviner's Kevlar",
    "description": "Upon casting an <span class=\"highlight\">ultimate ability</span> gain a <span class=\"highlight\">Barrier</span> and temporary <span class=\"highlight\">Spirit Power</span>.",
    "imagePath": "items/vitality/diviners_kevlar.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/diviners_kevlar_psd.webp"
  },
  {
    "id": "upgrade_healbuff",
    "statsId": 1427630806,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Healing",
      "Defense/Out of Combat Regen",
      "Defense/Regen",
      "Defense/Spirit Resistance",
      "Mobility/Move Speed",
      "Physical/Fire Rate"
    ],
    "label": "Healing Tempo",
    "description": "Applying {g:citadel_inline_attribute:'Heal'} to yourself or an ally grants the target {g:citadel_inline_attribute:'BonusFireRate'} and {g:citadel_inline_attribute:'BonusMoveSpeed'}.<br><br><span class=\"diminish\">Does not apply on innate Regen or passive Bullet/Spirit Lifesteals.</span>",
    "imagePath": "items/vitality/healing_tempo.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/healing_tempo_psd.webp"
  },
  {
    "id": "upgrade_auto_cleanse",
    "statsId": 951866250,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Anti-CC",
      "Defense/Barrier",
      "Defense/Out of Combat Regen",
      "Defense/Physical Resistance",
      "Defense/Spirit Resistance"
    ],
    "label": "Indomitable",
    "description": "",
    "imagePath": "items/vitality/indomitable.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/indomitable_psd.webp"
  },
  {
    "id": "upgrade_infuser",
    "statsId": 1797283378,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Defense/Lifesteal",
      "Defense/Spirit Resistance",
      "Misc/Active Items",
      "Spirit/Spirit Power"
    ],
    "label": "Infuser",
    "description": "Gain <span class=\"highlight\">Spirit Lifesteal</span> and <span class=\"highlight\">Spirit Power</span>.",
    "imagePath": "items/vitality/infuser.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/infuser_psd.webp"
  },
  {
    "id": "upgrade_inhibitor",
    "statsId": 2037039379,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Anti-Healing",
      "Disruption/Bullet Damage Reduction",
      "Disruption/Spirit Damage Reduction",
      "Physical/Weapon Damage"
    ],
    "label": "Inhibitor",
    "description": "Your bullets build up to reduce the target's <span class=\"highlight\">outgoing damage</span> and apply <span class=\"highlight\">healing reduction</span>.",
    "imagePath": "items/vitality/inhibitor.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/inhibitor_psd.webp"
  },
  {
    "id": "upgrade_juggernaut",
    "statsId": 1250307611,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Melee Resistance",
      "Defense/Regen",
      "Defense/Slow Resistance",
      "Disruption/Fire Rate Reduction",
      "Mobility/Move Speed"
    ],
    "label": "Juggernaut",
    "description": "",
    "imagePath": "items/vitality/juggernaut.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/juggernaut_psd.webp"
  },
  {
    "id": "upgrade_damage_recycler",
    "statsId": 865846625,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Lifesteal",
      "Physical/Weapon Damage",
      "Spirit/Spirit Power"
    ],
    "label": "Leech",
    "description": "Reduces the effect of enemy applied <span class=\"highlight\">healing reduction</span>.",
    "imagePath": "items/vitality/leech.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/leech_psd.webp"
  },
  {
    "id": "upgrade_phantom_strike",
    "statsId": 1371725689,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Disruption/Disarm",
      "Disruption/Slow",
      "Misc/Active Items",
      "Mobility/Teleport",
      "Physical/Weapon Damage",
      "Spirit/Spirit Damage",
      "Spirit/Spirit Power"
    ],
    "label": "Phantom Strike",
    "description": "<span class=\"highlight\">Teleport</span> to an enemy target and pull them to the ground. Dealing <span class=\"highlight\">damage</span>, <span class=\"highlight\">Move speed</span> reduction and <span class=\"highlight\">Disarm</span>.",
    "imagePath": "items/vitality/phantom_strike.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/phantom_strike_psd.webp"
  },
  {
    "id": "upgrade_deflecting_armor",
    "statsId": 3491236900,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Physical Resistance"
    ],
    "label": "Plated Armor",
    "description": "Gain a chance to either deflect incoming bullets, preventing all {g:citadel_inline_attribute:'WeaponDamage'} or prevent all <span class=\"highlight\">on-hit effects</span> from bullets.",
    "imagePath": "items/vitality/plated_armor.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/plated_armor_psd.webp"
  },
  {
    "id": "upgrade_siphon_bullets",
    "statsId": 1282141666,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Healing",
      "Defense/Physical Resistance",
      "Physical/Weapon Damage",
      "Spirit/Health % Damage"
    ],
    "label": "Siphon Bullets",
    "description": "",
    "imagePath": "items/vitality/siphon_bullets.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/siphon_bullets_psd.webp"
  },
  {
    "id": "upgrade_spellbreaker",
    "statsId": 1955841979,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Debuff Resistance",
      "Defense/HP",
      "Defense/Spirit Resistance"
    ],
    "label": "Spellbreaker",
    "description": "The next instance of high {g:citadel_inline_attribute:'SpiritDamage'} you take is significantly reduced.",
    "imagePath": "items/vitality/spellbreaker.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/spellbreaker_psd.webp"
  },
  {
    "id": "upgrade_unstoppable",
    "statsId": 3357231760,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Anti-CC",
      "Defense/Debuff Resistance",
      "Defense/HP",
      "Misc/Active Items"
    ],
    "label": "Unstoppable",
    "description": "Temporarily suppress <span class=\"highlight\">negative status effects</span> and become <span class=\"highlight\">immune</span> to <span class=\"highlight\">Stun, Silence, Sleep, Root, and Disarm</span>. <br>Cannot be used while <span class=\"highlight\">Stunned</span> or <span class=\"highlight\">Slept</span>.",
    "imagePath": "items/vitality/unstoppable.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/unstoppable_psd.webp"
  },
  {
    "id": "upgrade_surging_power",
    "statsId": 1055679805,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Defense/Lifesteal",
      "Defense/Physical Resistance",
      "Misc/Active Items",
      "Physical/Fire Rate",
      "Physical/Weapon Damage"
    ],
    "label": "Vampiric Burst",
    "description": "",
    "imagePath": "items/vitality/vampiric_burst.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/vampiric_burst_psd.webp"
  },
  {
    "id": "upgrade_absorbing_armor",
    "statsId": 3028234315,
    "category": "vitality",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Spirit Resistance",
      "Spirit/Cooldown & Charges",
      "Spirit/Spirit Damage"
    ],
    "label": "Witchmail",
    "description": "Taking heavy hits of {g:citadel_inline_attribute:'SpiritDamage'} from an enemy reduces a <span class=\"highlight\">random ability cooldown</span>.",
    "imagePath": "items/vitality/witchmail.png",
    "iconUrl": "assets/deadlock/panorama/images/items/vitality/witchmail_psd.webp"
  },
  {
    "id": "upgrade_close_range",
    "statsId": 1342610602,
    "category": "weapon",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Melee Resistance",
      "Physical/Range",
      "Physical/Weapon Damage"
    ],
    "label": "Close Quarters",
    "description": "Deal additional <span class=\"highlight\">Weapon Damage</span> when in <span class=\"highlight\">close range</span> to your target.",
    "imagePath": "items/weapon/close_quarters.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/close_quarters_psd.webp"
  },
  {
    "id": "upgrade_clip_size",
    "statsId": 1548066885,
    "category": "weapon",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Ammo",
      "Physical/Weapon Damage"
    ],
    "label": "Extended Magazine",
    "description": "",
    "imagePath": "items/weapon/basic_magazine.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/basic_magazine_psd.webp"
  },
  {
    "id": "upgrade_headshot_booster",
    "statsId": 2010028405,
    "category": "weapon",
    "tier": 1,
    "cost": 800,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Physical/Additional Physical Damage"
    ],
    "label": "Headshot Booster",
    "description": "Your next <span class=\"highlight\">headshot</span> against an enemy Hero deals {g:citadel_inline_attribute:'BonusWeaponDamage'}.",
    "imagePath": "items/weapon/headshot_booster.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/headshot_booster_psd.webp"
  },
  {
    "id": "upgrade_high_velocity_mag",
    "statsId": 3077079169,
    "category": "weapon",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Bullet Velocity",
      "Physical/Weapon Damage"
    ],
    "label": "High-Velocity Rounds",
    "description": "",
    "imagePath": "items/weapon/high_velocity_rounds.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/high_velocity_rounds_psd.webp"
  },
  {
    "id": "upgrade_non_player_bonus",
    "statsId": 1009965641,
    "category": "weapon",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Defense/Physical Resistance",
      "Physical/Weapon Damage"
    ],
    "label": "Monster Rounds",
    "description": "",
    "imagePath": "items/weapon/monster_rounds.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/monster_rounds_psd.webp"
  },
  {
    "id": "upgrade_rapid_rounds",
    "statsId": 668299740,
    "category": "weapon",
    "tier": 1,
    "cost": 800,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Fire Rate"
    ],
    "label": "Rapid Rounds",
    "description": "",
    "imagePath": "items/weapon/rapid_rounds.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/rapid_rounds_psd.webp"
  },
  {
    "id": "upgrade_medic_bullets",
    "statsId": 3862866912,
    "category": "weapon",
    "tier": 1,
    "cost": 800,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Healing",
      "Physical/Weapon Damage"
    ],
    "label": "Restorative Shot",
    "description": "Your next bullet will <span class=\"highlight\">heal</span> you based on what target you hit.",
    "imagePath": "items/weapon/restorative_shot.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/restorative_shot_psd.webp"
  },
  {
    "id": "upgrade_active_reload",
    "statsId": 381961617,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Lifesteal",
      "Mobility/Move Speed",
      "Physical/Ammo",
      "Physical/Fire Rate"
    ],
    "label": "Active Reload",
    "description": "While reloading, pressing {g:citadel_binding:'Reload'} during the highlighted portion will <span class=\"highlight\">instantly finish your reload</span> and grant you <span class=\"highlight\">Fire Rate</span>, <span class=\"highlight\">Bullet Lifesteal</span> and <span class=\"highlight\">Move Speed</span>.",
    "imagePath": "items/weapon/active_reload.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/active_reload_psd.webp"
  },
  {
    "id": "upgrade_fleetfoot_boots",
    "statsId": 3403085434,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Defense/Slow Resistance",
      "Misc/Active Items",
      "Mobility/Jump/Dash/Slide",
      "Mobility/Move Speed",
      "Physical/Weapon Damage"
    ],
    "label": "Fleetfoot",
    "description": "",
    "imagePath": "items/weapon/fleetfoot.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/fleetfoot_psd.webp"
  },
  {
    "id": "upgrade_intensifying_clip",
    "statsId": 2407033488,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Ammo",
      "Physical/Weapon Damage"
    ],
    "label": "Intensifying Magazine",
    "description": "Increases <span class=\"highlight\">Weapon Damage</span> as you continuously fire your weapon.",
    "imagePath": "items/weapon/intensifying_magazine.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/intensifying_magazine_psd.webp"
  },
  {
    "id": "upgrade_kinetic_sash",
    "statsId": 3977876567,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": true,
    "legacyRemoveWarning": true,
    "activationBadge": "",
    "shopFilters": [
      "Mobility/Jump/Dash/Slide",
      "Mobility/Stamina",
      "Physical/Ammo",
      "Physical/Fire Rate"
    ],
    "label": "Kinetic Dash",
    "description": "When you <span class=\"highlight\">Dash-Jump</span> you gain <span class=\"highlight\">Fire Rate</span> and bonus <span class=\"highlight\">Ammo</span> until your next reload. Lasts up to {s:AbilityDuration}s.",
    "imagePath": "items/weapon/kinetic_dash.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/kinetic_dash_psd.webp"
  },
  {
    "id": "upgrade_long_range",
    "statsId": 3331811235,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Mobility/Sprint",
      "Physical/Range",
      "Physical/Weapon Damage"
    ],
    "label": "Long Range",
    "description": "Deal additional <span class=\"highlight\">Weapon Damage</span> when <span class=\"highlight\">beyond a minimum distance</span> from your target.",
    "imagePath": "items/weapon/long_range.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/long_range_psd.webp"
  },
  {
    "id": "upgrade_melee_charge",
    "statsId": 26002154,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Physical/Melee"
    ],
    "label": "Melee Charge",
    "description": "Your next <span class=\"highlight\">Heavy Melee</span> attack against an enemy <span class=\"highlight\">deals increased damage</span>.",
    "imagePath": "items/weapon/melee_charge.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/melee_charge_psd.webp"
  },
  {
    "id": "upgrade_crackshot",
    "statsId": 395867183,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Spirit/Spirit Damage",
      "Spirit/Spirit Power"
    ],
    "label": "Mystic Shot",
    "description": "Your next bullet deals bonus {g:citadel_inline_attribute:'SpiritDamage'}.",
    "imagePath": "items/weapon/mystic_shot.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/mystic_shot_psd.webp"
  },
  {
    "id": "upgrade_pristine_emblem",
    "statsId": 2064029594,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Bullet Velocity",
      "Physical/Weapon Damage",
      "Spirit/Spirit Power"
    ],
    "label": "Opening Rounds",
    "description": "Your attacks have additional <span class=\"highlight\">Weapon Damage</span> against <span class=\"highlight\">enemies above {s:EnemyLifeThreshold}% health</span>.",
    "imagePath": "items/weapon/opening_rounds.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/opening_rounds_psd.webp"
  },
  {
    "id": "upgrade_rechargingbullets",
    "statsId": 1763073141,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Ammo",
      "Physical/Weapon Damage"
    ],
    "label": "Recharging Rush",
    "description": "Dealing significant {g:citadel_inline_attribute:'WeaponDamage'} replenishes a charge for <span class=\"highlight\">each of your charged abilities</span>.",
    "imagePath": "items/weapon/recharging_rounds.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/recharging_rounds_psd.webp"
  },
  {
    "id": "upgrade_slowing_bullets",
    "statsId": 393974127,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Disruption/Slow"
    ],
    "label": "Slowing Bullets",
    "description": "Your bullets build up a <span class=\"highlight\">Movement Slow</span> on enemies.",
    "imagePath": "items/weapon/slowing_bullets.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/slowing_bullets_psd.webp"
  },
  {
    "id": "upgrade_tech_defense_shredders",
    "statsId": 1144549437,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Lifesteal",
      "Disruption/Spirit Vulnerability"
    ],
    "label": "Spirit Shredder",
    "description": "Your bullets apply a debuff that reduces the <span class=\"highlight\">Spirit Resist</span> of the target and grants you and your allies <span class=\"highlight\">Spirit Lifesteal</span> against them.",
    "imagePath": "items/weapon/spirit_shredder_bullets.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/spirit_shredder_bullets_psd.webp"
  },
  {
    "id": "upgrade_split_shot",
    "statsId": 3647584222,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Misc/Active Items",
      "Physical/Additional Physical Damage",
      "Physical/Weapon Damage"
    ],
    "label": "Split Shot",
    "description": "Make your weapon fire <span class=\"highlight\">multishot</span>. <br><br> Hitting more than one Hero per attack will grant a <span class=\"highlight\">stacking weapon damage bonus</span>. <br><br><span class=\"diminish\">Targets can only be hit once per multishot.</span>",
    "imagePath": "items/weapon/split_shot.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/split_shot_psd.webp"
  },
  {
    "id": "upgrade_weapon_backstabber",
    "statsId": 98582110,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Physical Vulnerability",
      "Mobility/Move Speed",
      "Spirit/Spirit Damage"
    ],
    "label": "Stalker",
    "description": "Dealing {g:citadel_inline_attribute:'WeaponDamage'} at close range opens a wound and grants you {g:citadel_inline_attribute:'BonusMoveSpeed'}. <br><br>Wounded enemies take {g:citadel_inline_attribute:'SpiritDPS'}, have reduced {g:citadel_inline_attribute:'BulletResist'}, and are revealed <span class=\"highlight\">through walls</span>.",
    "imagePath": "items/weapon/backstabber.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/backstabber_psd.webp"
  },
  {
    "id": "upgrade_blitz_bullets",
    "statsId": 4104549924,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Mobility/Sprint",
      "Physical/Fire Rate"
    ],
    "label": "Swift Striker",
    "description": "",
    "imagePath": "items/weapon/swift_striker.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/swift_striker_psd.webp"
  },
  {
    "id": "upgrade_titan_round",
    "statsId": 2356412290,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Ammo",
      "Physical/Weapon Damage"
    ],
    "label": "Titanic Magazine",
    "description": "",
    "imagePath": "items/weapon/titanic_magazine.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/titanic_magazine_psd.webp"
  },
  {
    "id": "upgrade_headshot_booster2",
    "statsId": 1770441818,
    "category": "weapon",
    "tier": 2,
    "cost": 1600,
    "defaultSelected": true,
    "legacyRemoveWarning": true,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Physical Vulnerability"
    ],
    "label": "Weakening Headshot",
    "description": "Landing a <span class=\"highlight\">Headshot</span> reduces their <span class=\"highlight\">Bullet Resist</span>.",
    "imagePath": "items/weapon/weakening_headshot.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/weakening_headshot_psd.webp"
  },
  {
    "id": "upgrade_thermal_detonator",
    "statsId": 1932939246,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Disruption/Physical Vulnerability",
      "Misc/Active Items",
      "Spirit/Spirit Damage",
      "Spirit/Spirit Power"
    ],
    "label": "Alchemical Fire",
    "description": "Throw a flask that explodes on contact, creating an area that does increasing {g:citadel_inline_attribute:'SpiritDamage'} <span class=\"highlight\">per second</span> and reduces enemy <span class=\"highlight\">Bullet Resist</span>.<br><br>{s:NonHeroReductionPercent}% less effective vs non-heroes.",
    "imagePath": "items/weapon/alchemical_fire.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/alchemical_fire_psd.webp"
  },
  {
    "id": "upgrade_bulletshredimbue",
    "statsId": 3294954488,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": true,
    "activationBadge": "imbue",
    "shopFilters": [
      "Misc/Imbue Items",
      "Physical/Weapon Damage",
      "Spirit/Range"
    ],
    "label": "Ballistic Enchantment",
    "description": "Imbue an ability with increased <span class=\"highlight\">range</span>. Dealing damage with that ability grants you increased <span class=\"highlight\">weapon damage</span> per <span class=\"highlight\">unique hero hit</span>. Has reduced effect on non-heroes.",
    "imagePath": "items/weapon/alchemical_seal.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/alchemical_seal_psd.webp"
  },
  {
    "id": "upgrade_berserker",
    "statsId": 1414319208,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Physical/Weapon Damage"
    ],
    "label": "Berserker",
    "description": "Your <span class=\"highlight\">Weapon Damage</span> increases as you take sustained damage.",
    "imagePath": "items/weapon/berserker.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/berserker_psd.webp"
  },
  {
    "id": "upgrade_blood_tribute",
    "statsId": 989206714,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Debuff Resistance",
      "Defense/Out of Combat Regen",
      "Defense/Spirit Resistance",
      "Misc/Active Items",
      "Mobility/Move Speed",
      "Physical/Fire Rate"
    ],
    "label": "Blood Tribute",
    "description": "Toggle: Continually sacrifice Health to improve {g:citadel_inline_attribute:'FireRate'}, <span class=\"highlight\">Debuff Resistance</span> and <span class=\"highlight\">Move Speed</span>.",
    "imagePath": "items/weapon/blood_tribute.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/blood_tribute_psd.webp"
  },
  {
    "id": "upgrade_burst_fire",
    "statsId": 2739107182,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Mobility/Jump/Dash/Slide",
      "Mobility/Move Speed",
      "Physical/Fire Rate"
    ],
    "label": "Burst Fire",
    "description": "Briefly gain <span class=\"highlight\">Fire Rate</span> and <span class=\"highlight\">Move Speed</span> when one of your bullets hits a hero.",
    "imagePath": "items/weapon/burst_fire.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/burst_fire_psd.webp"
  },
  {
    "id": "upgrade_non_player_bonus_sacrifice",
    "statsId": 709540378,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": true,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/HP",
      "Defense/Out of Combat Regen",
      "Defense/Physical Resistance",
      "Misc/Active Items",
      "Physical/Weapon Damage",
      "Spirit/Range"
    ],
    "label": "Cultist Sacrifice",
    "description": "Target an enemy NPC and consume it for <span class=\"highlight\">{s:BonusSoulsPct}% Bonus Souls</span> and grants a powerful long lasting buff.",
    "imagePath": "items/weapon/cultist_sacrifice.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/cultist_sacrifice_psd.webp"
  },
  {
    "id": "upgrade_reinforcing_casings",
    "statsId": 2463960640,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Physical Resistance",
      "Physical/Ammo",
      "Physical/Weapon Damage"
    ],
    "label": "Escalating Resilience",
    "description": "Grants <span class=\"highlight\">Bullet Resist</span> when your bullets hit a hero. <span class=\"highlight\">Each shot can only grant one stack.</span>",
    "imagePath": "items/weapon/escalating_resilience.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/escalating_resilience_psd.webp"
  },
  {
    "id": "upgrade_express_shot",
    "statsId": 690458959,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Bullet Velocity",
      "Physical/Weapon Damage"
    ],
    "label": "Express Shot",
    "description": "Your next attack will <span class=\"highlight\">fire twice</span> in quick succession with <span class=\"highlight\">increased damage</span> and velocity. This attack consumes extra ammo.",
    "imagePath": "items/weapon/express_shot.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/express_shot_psd.webp"
  },
  {
    "id": "upgrade_headhunter",
    "statsId": 4053935515,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Healing",
      "Mobility/Move Speed",
      "Physical/Additional Physical Damage",
      "Physical/Weapon Damage"
    ],
    "label": "Headhunter",
    "description": "Your next <span class=\"highlight\">headshot</span> against an enemy Hero deals {g:citadel_inline_attribute:'BonusWeaponDamage'}, {g:citadel_inline_attribute:'Heal'} you, and briefly grants {g:citadel_inline_attribute:'BonusMoveSpeed'}.",
    "imagePath": "items/weapon/headhunter.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/headhunter_psd.webp"
  },
  {
    "id": "upgrade_dps_aura",
    "statsId": 2108215830,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Misc/Active Items",
      "Mobility/Move Speed",
      "Mobility/Sprint",
      "Physical/Fire Rate"
    ],
    "label": "Heroic Aura",
    "description": "Provides <span class=\"highlight\">Bullet Resist</span> to nearby friendly units.",
    "imagePath": "items/weapon/heroic_aura.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/heroic_aura_psd.webp"
  },
  {
    "id": "upgrade_hollow_point_rounds",
    "statsId": 2678489038,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Out of Combat Regen",
      "Disruption/Physical Vulnerability",
      "Physical/Weapon Damage"
    ],
    "label": "Hollow Point",
    "description": "When you are <span class=\"highlight\">above {s:LifeThreshold}% health</span>, deal additional <span class=\"highlight\">Weapon Damage</span> and your bullets reduce enemy <span class=\"highlight\">Bullet Resist</span>.",
    "imagePath": "items/weapon/hollow_point.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/hollow_point_psd.webp"
  },
  {
    "id": "upgrade_bullet_armor_reduction_aura",
    "statsId": 2481177645,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Fire Rate Reduction",
      "Disruption/Physical Vulnerability",
      "Mobility/Sprint"
    ],
    "label": "Hunter's Aura",
    "description": "Reduces nearby enemies' <span class=\"highlight\">Bullet Resist and Fire Rate</span>. If there is only one enemy hero nearby, this <span class=\"highlight\">effect is doubled</span>.",
    "imagePath": "items/weapon/hunters_aura.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/hunters_aura_psd.webp"
  },
  {
    "id": "upgrade_close_quarter_combat",
    "statsId": 2095565695,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": true,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Melee Resistance",
      "Disruption/Slow",
      "Physical/Range",
      "Physical/Weapon Damage"
    ],
    "label": "Point Blank",
    "description": "When in <span class=\"highlight\">close range</span> to your target, gain <span class=\"highlight\">Weapon Damage</span> and your bullets apply a <span class=\"highlight\">Movement Slow</span>.",
    "imagePath": "items/weapon/point_blank.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/point_blank_psd.webp"
  },
  {
    "id": "upgrade_cloaking_device_active",
    "statsId": 1798666702,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Defense/Out of Combat Regen",
      "Misc/Active Items",
      "Mobility/Move Speed",
      "Mobility/Sprint",
      "Mobility/Stealth",
      "Physical/Weapon Damage",
      "Spirit/Spirit Power"
    ],
    "label": "Shadow Weave",
    "description": "Become <span class=\"highlight\">Stealthed</span>. Whenever you take damage while Stealthed you get briefly revealed.",
    "imagePath": "items/weapon/shadow_weave.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/shadow_weave_psd.webp"
  },
  {
    "id": "upgrade_sharpshooter",
    "statsId": 2152872419,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Mobility/Sprint",
      "Physical/Bullet Velocity",
      "Physical/Range",
      "Physical/Weapon Damage"
    ],
    "label": "Sharpshooter",
    "description": "Deal additional <span class=\"highlight\">Weapon Damage</span> when <span class=\"highlight\">beyond a minimum distance</span> from your target.",
    "imagePath": "items/weapon/sharp_shooter.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/sharp_shooter_psd.webp"
  },
  {
    "id": "upgrade_spellslinger_headshots",
    "statsId": 4075861416,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": true,
    "legacyRemoveWarning": true,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Lifesteal",
      "Disruption/Spirit Vulnerability"
    ],
    "label": "Spirit Rend",
    "description": "",
    "imagePath": "items/weapon/spellslinger_headshots.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/spellslinger_headshots_psd.webp"
  },
  {
    "id": "upgrade_chain_lightning",
    "statsId": 811521119,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Spirit/Spirit Damage"
    ],
    "label": "Tesla Bullets",
    "description": "Your bullets have a chance to <span class=\"highlight\">shock</span> your target. The <span class=\"highlight\">shock</span> will jump to a nearby enemy.",
    "imagePath": "items/weapon/tesla_bullets.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/tesla_bullets_psd.webp"
  },
  {
    "id": "upgrade_toxic_bullets",
    "statsId": 3696726732,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Disruption/Anti-Healing",
      "Spirit/Health % Damage"
    ],
    "label": "Toxic Bullets",
    "description": "Your bullets build up a <span class=\"highlight\">Bleed</span> on enemies, causing them to lose a <span class=\"highlight\">percentage</span> of their <span class=\"highlight\">Max Health</span> over time. Also reduces <span class=\"highlight\">Incoming Healing</span> on the bleeding target.",
    "imagePath": "items/weapon/toxic_bullets.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/toxic_bullets_psd.webp"
  },
  {
    "id": "upgrade_weighted_shots",
    "statsId": 3791587546,
    "category": "weapon",
    "tier": 3,
    "cost": 3200,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Debuff Resistance",
      "Disruption/Slow",
      "Physical/Weapon Damage"
    ],
    "label": "Weighted Shots",
    "description": "Your bullets build up a <span class=\"highlight\">Movement Slow</span> on enemies.",
    "imagePath": "items/weapon/weighted_shots.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/weighted_shots_psd.webp"
  },
  {
    "id": "upgrade_aprounds",
    "statsId": 673001892,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Bullet Velocity",
      "Physical/Weapon Damage"
    ],
    "label": "Armor Piercer",
    "description": "Your Bullets have a chance to become unavoidable, <span class=\"highlight\">piercing through</span> enemies and <span class=\"highlight\">ignoring their Bullet Resistance</span>.",
    "imagePath": "items/weapon/armor_piercing_rounds.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/armor_piercing_rounds_psd.webp"
  },
  {
    "id": "upgrade_capacitor",
    "statsId": 710436191,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "active",
    "shopFilters": [
      "Disruption/Slow",
      "Misc/Active Items",
      "Physical/Fire Rate",
      "Spirit/Spirit Damage"
    ],
    "label": "Capacitor",
    "description": "Launch a projectile that deals <span class=\"highlight\">{g:citadel_inline_attribute:'SpiritIcon'}damage</span>, applies a strong slow that recovers over time, <span class=\"highlight\">prevents Stamina usage</span> and <span class=\"highlight\">Silences</span> their <span class=\"highlight\">movement-based items and abilities</span>.",
    "imagePath": "items/weapon/capacitor.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/capacitor_psd.webp"
  },
  {
    "id": "upgrade_banshee_slugs",
    "statsId": 3884003354,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Disruption/Anti-Healing",
      "Disruption/Physical Vulnerability",
      "Disruption/Spirit Vulnerability"
    ],
    "label": "Crippling Headshot",
    "description": "",
    "imagePath": "items/weapon/crippling_headshot.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/crippling_headshot_psd.webp"
  },
  {
    "id": "upgrade_crushing_fists",
    "statsId": 800008313,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": true,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Physical Resistance",
      "Disruption/Physical Vulnerability",
      "Disruption/Stun",
      "Physical/Melee"
    ],
    "label": "Crushing Fists",
    "description": "Your <span class=\"highlight\">{g:citadel_inline_attribute:'MeleeDamage'}</span> will <span class=\"highlight\">restore ammo</span> and apply a <span class=\"highlight\">stacking bullet resist debuff</span> on enemies. Heavy melee applies 2 stacks. <br><br>If the target reaches max stacks, they will be <span class=\"highlight\">stunned</span>.",
    "imagePath": "items/weapon/crushing_fists.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/crushing_fists_psd.webp"
  },
  {
    "id": "upgrade_fervor",
    "statsId": 339443430,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Debuff Resistance",
      "Defense/HP",
      "Defense/Lifesteal",
      "Mobility/Move Speed",
      "Physical/Fire Rate"
    ],
    "label": "Frenzy",
    "description": "",
    "imagePath": "items/weapon/frenzy.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/frenzy_psd.webp"
  },
  {
    "id": "upgrade_glass_cannon",
    "statsId": 365620721,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Fire Rate",
      "Physical/Weapon Damage"
    ],
    "label": "Glass Cannon",
    "description": "Each hero kill grants <span class=\"highlight\">permanent Fire Rate</span> (up to a max of {s:MaxStacks} times). Death results in the loss of 1 stack.",
    "imagePath": "items/weapon/glass_cannon.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/glass_cannon_psd.webp"
  },
  {
    "id": "upgrade_critshot",
    "statsId": 1396247347,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": true,
    "legacyRemoveWarning": true,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Additional Physical Damage",
      "Physical/Ammo"
    ],
    "label": "Lucky Shot",
    "description": "Your bullets have a chance to be empowered, causing them to deal <span class=\"highlight\">bonus weapon damage</span> on hit.<br><span class=\"diminish\">Bonus damage cannot Crit.</span>",
    "imagePath": "items/weapon/lucky_shot.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/lucky_shot_psd.webp"
  },
  {
    "id": "upgrade_ricochet",
    "statsId": 2480592370,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Fire Rate"
    ],
    "label": "Ricochet",
    "description": "Your bullets will <span class=\"highlight\">ricochet</span> on enemies near your target, <span class=\"highlight\">applying any bullet procs</span> and <span class=\"highlight\">dealing a percentage of the original damage.</span>",
    "imagePath": "items/weapon/ricochet.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/ricochet_psd.webp"
  },
  {
    "id": "upgrade_proc_silence",
    "statsId": 1113837674,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/Spirit Resistance",
      "Disruption/Silence",
      "Disruption/Spirit Damage Reduction"
    ],
    "label": "Silencer",
    "description": "Your bullets build up to a <span class=\"highlight\">Silence</span>. Victims are immune to the build up for <span class=\"highlight\">{s:ImmunityDuration}s</span> after silence expires.",
    "imagePath": "items/weapon/silencer.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/silencer_psd.webp"
  },
  {
    "id": "upgrade_enchanted_holsters",
    "statsId": 2221211450,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Physical/Ammo",
      "Physical/Fire Rate",
      "Spirit/Cooldown & Charges"
    ],
    "label": "Spellslinger",
    "description": "While in-combat whenever you cast an ability or item, gain a stacking buff that improves fire rate and reload speed. <br><span class=\"diminish\">Each stack refreshes the duration.</span>",
    "imagePath": "items/weapon/spell_slinger.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/spell_slinger_psd.webp"
  },
  {
    "id": "upgrade_tech_overflow",
    "statsId": 2226497419,
    "category": "weapon",
    "tier": 4,
    "cost": 6400,
    "defaultSelected": false,
    "legacyRemoveWarning": false,
    "activationBadge": "",
    "shopFilters": [
      "Defense/HP",
      "Defense/Lifesteal",
      "Physical/Fire Rate",
      "Spirit/Duration",
      "Spirit/Spirit Power"
    ],
    "label": "Spiritual Overflow",
    "description": "Gain bonus <span class=\"highlight\">Fire Rate</span>, <span class=\"highlight\">Spirit Power</span> and <span class=\"highlight\">Spirit Lifesteal</span> by <span class=\"highlight\">charging up</span> when shooting heroes.",
    "imagePath": "items/weapon/spiritual_overflow.png",
    "iconUrl": "assets/deadlock/panorama/images/items/weapon/spiritual_overflow_psd.webp"
  }
]);

export { PASSIVE_FLAG_TYPE_OFFSETS } from './passiveFlagOffsets.generated.js';

export const TIER_COSTS = Object.freeze({
  "1": 800,
  "2": 1600,
  "3": 3200,
  "4": 6400
});
