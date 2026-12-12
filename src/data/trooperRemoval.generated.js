export const TROOPER_REMOVAL = Object.freeze({
  vpkPath: "scripts/npc_units.vdata_c",
  templatePath: "templates/removal/scripts/npc_units.vdata_c.template",
  templateSha256: "656cf67c02ca14fd07bcdc1b3ad89b4c6e83487a576e0edb8a9fd50d7a0bc6de",
  stockSha256: "d30314b4a7b06638341a66291e5e59b2a53b74dab39a0df690057de4d1457b0b",
  effects: Object.freeze({
    tracers: Object.freeze([
      Object.freeze({"record":"trooper_base","weapon":"primary","offset":60716,"stringId":86,"value":"particles/weapon_fx/trooper/trooper_bullet_travel.vpcf"}),
      Object.freeze({"record":"trooper_base","weapon":"boss","offset":61000,"stringId":93,"value":"particles/trooper/trooper_lob_tracer.vpcf"}),
      Object.freeze({"record":"trooper_zipline_container","weapon":"primary","offset":61832,"stringId":86,"value":"particles/weapon_fx/trooper/trooper_bullet_travel.vpcf"}),
      Object.freeze({"record":"trooper_zipline_container","weapon":"boss","offset":62116,"stringId":93,"value":"particles/trooper/trooper_lob_tracer.vpcf"}),
      Object.freeze({"record":"trooper_normal","weapon":"primary","offset":62968,"stringId":86,"value":"particles/weapon_fx/trooper/trooper_bullet_travel.vpcf"}),
      Object.freeze({"record":"trooper_normal","weapon":"boss","offset":63260,"stringId":93,"value":"particles/trooper/trooper_lob_tracer.vpcf"}),
      Object.freeze({"record":"trooper_medic","weapon":"primary","offset":64240,"stringId":86,"value":"particles/weapon_fx/trooper/trooper_bullet_travel.vpcf"}),
      Object.freeze({"record":"trooper_medic","weapon":"boss","offset":64524,"stringId":93,"value":"particles/trooper/trooper_lob_tracer.vpcf"}),
      Object.freeze({"record":"trooper_melee","weapon":"primary","offset":65524,"stringId":86,"value":"particles/weapon_fx/trooper/trooper_bullet_travel.vpcf"}),
      Object.freeze({"record":"trooper_melee","weapon":"boss","offset":65804,"stringId":93,"value":"particles/trooper/trooper_lob_tracer.vpcf"})
    ]),
    muzzleFlash: Object.freeze([
      Object.freeze({"record":"trooper_base","weapon":"primary","offset":60724,"stringId":55,"value":"particles/weapon_fx/trooper/trooper_muzzle_flash.vpcf"}),
      Object.freeze({"record":"trooper_base","weapon":"boss","offset":61044,"stringId":95,"value":"particles/trooper/trooper_lob_muzzle_flash.vpcf"}),
      Object.freeze({"record":"trooper_zipline_container","weapon":"primary","offset":61840,"stringId":55,"value":"particles/weapon_fx/trooper/trooper_muzzle_flash.vpcf"}),
      Object.freeze({"record":"trooper_zipline_container","weapon":"boss","offset":62160,"stringId":95,"value":"particles/trooper/trooper_lob_muzzle_flash.vpcf"}),
      Object.freeze({"record":"trooper_normal","weapon":"primary","offset":62976,"stringId":55,"value":"particles/weapon_fx/trooper/trooper_muzzle_flash.vpcf"}),
      Object.freeze({"record":"trooper_normal","weapon":"boss","offset":63304,"stringId":95,"value":"particles/trooper/trooper_lob_muzzle_flash.vpcf"}),
      Object.freeze({"record":"trooper_medic","weapon":"primary","offset":64248,"stringId":55,"value":"particles/weapon_fx/trooper/trooper_muzzle_flash.vpcf"}),
      Object.freeze({"record":"trooper_medic","weapon":"boss","offset":64568,"stringId":95,"value":"particles/trooper/trooper_lob_muzzle_flash.vpcf"}),
      Object.freeze({"record":"trooper_melee","weapon":"primary","offset":65532,"stringId":55,"value":"particles/weapon_fx/trooper/trooper_muzzle_flash.vpcf"}),
      Object.freeze({"record":"trooper_melee","weapon":"boss","offset":65848,"stringId":95,"value":"particles/trooper/trooper_lob_muzzle_flash.vpcf"})
    ]),
    meleeSwing: Object.freeze([
      Object.freeze({"record":"trooper_melee","weapon":null,"offset":66068,"stringId":232,"value":"particles/npc/npc_melee_swing.vpcf"})
    ])
  })
});
