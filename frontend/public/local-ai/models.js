/**
 * Every trained model Xroga can run on a person's own device: where it comes from, the exact version, its licence, and
 * the size and SHA-256 of each file. A file that does not match is thrown away. Nothing here is loaded before it is needed.
 */
export const MODELS = {
  picture: { repo: 'UtopiaIA/sana-sprint-0.6b-1024px-onnx-web', revision: '131c0f31f7607f8e92e7209dfeb968e8b7f44374', licence: 'Apache-2.0; its text part is made from Gemma and follows the Gemma terms', use: 'pictures from words', files: [
    ['NOTICE', 552],
    ['text_encoder/embed_tokens_q4.bin', 294912000, 'd35527833b24b6f06b81f7823cdd6c820ccd329b270e021e6d0862b6621eb6a2'],
    ['text_encoder/embed_tokens_q4_scales.bin', 36864000, '383dbe086c9e40c573ac7289939889b95c43134f53e47776511203a6747faaf6'],
    ['text_encoder/model_q4.onnx', 1298421504, '3f39b9db293dbaa0c504811fb4164956eddc4cb8eee09a1a22496fca6ceea90e'],
    ['transformer/model_fp16.onnx', 1189024647, 'bfc4993efd67fd5164a8cfb981284c340a74a6b5e36deb23baea986cf0085d83'],
    ['vae_decoder/model_fp16.onnx', 318818869, 'a1c88900bbbdc80f876ca8f7dc2735829fe16615d7acccafc4ba8eff3e6b0591'],
  ] },
  words: { repo: 'Efficient-Large-Model/Sana_Sprint_0.6B_1024px_diffusers', revision: 'aa76e7f4f4928f378716b6716a2130fba3caf5b1', licence: 'Apache-2.0', use: 'pictures from words', files: [
    ['tokenizer/special_tokens_map.json', 636],
    ['tokenizer/tokenizer.json', 34362873, '5f7eee611703c5ce5d1eee32d9cdcfe465647b8aff0c1dfb3bed7ad7dbb05060'],
    ['tokenizer/tokenizer_config.json', 46996],
  ] },
  redraw: { repo: 'UtopiaIA/sana-sprint-0.6b-1024px-onnx-web', revision: '131c0f31f7607f8e92e7209dfeb968e8b7f44374', licence: 'Apache-2.0', use: 'pictures from a picture', files: [
    ['vae_encoder/model_fp16.onnx', 306441950, '32ce0774a4a1d3eb2a41783f0062609822d05f66538e939b1c96db83e527d191'],
  ] },
  speak: { repo: 'Supertone/supertonic-3', revision: '3cadd1ee6394adea1bd021217a0e650ede09a323', licence: 'OpenRAIL-M', use: 'reading aloud', files: [
    ['onnx/duration_predictor.onnx', 3700147, 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db'],
    ['onnx/text_encoder.onnx', 36416150, 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff'],
    ['onnx/tts.json', 8253],
    ['onnx/unicode_indexer.json', 277676],
    ['onnx/vector_estimator.onnx', 256534781, '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c'],
    ['onnx/vocoder.onnx', 101424195, '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba'],
    ['voice_styles/F1.json', 292046],
    ['voice_styles/F2.json', 292423],
    ['voice_styles/F3.json', 290794],
    ['voice_styles/F4.json', 291808],
    ['voice_styles/F5.json', 291479],
    ['voice_styles/M1.json', 291748],
    ['voice_styles/M2.json', 292055],
    ['voice_styles/M3.json', 290198],
    ['voice_styles/M4.json', 291522],
    ['voice_styles/M5.json', 291469],
  ] },
  hear: { repo: 'onnx-community/whisper-base_timestamped', revision: '608c49e61301901684bc36cac8f74b95ff6b5a8e', licence: 'Apache-2.0', use: 'writing down speech', files: [
    ['added_tokens.json', 34604],
    ['config.json', 2243],
    ['generation_config.json', 3832],
    ['merges.txt', 493869],
    ['normalizer.json', 52666],
    ['onnx/decoder_model_merged_quantized.onnx', 53712708, 'cf9a8d5bcddc0917a0078135b484cedcaf44f28909cd91910abd29dced9171db'],
    ['onnx/encoder_model_quantized.onnx', 23159167, '2714484ebe1bae7c1646e8eadb768bb9d415cf11763466d21f23039a29c62e6f'],
    ['preprocessor_config.json', 339],
    ['quantize_config.json', 10126],
    ['special_tokens_map.json', 2194],
    ['tokenizer.json', 2480466],
    ['tokenizer_config.json', 282682],
    ['vocab.json', 1036584],
  ] },
  turns: { repo: 'onnx-community/pyannote-segmentation-3.0', revision: '733a93b6473d019a773298e08cefa686894b1854', licence: 'MIT', use: 'telling speakers apart', files: [
    ['config.json', 408],
    ['onnx/model.onnx', 5986908, '057ee564753071c0b09b5b611648b50ac188d50846bff5f01e9f7bbf1591ea25'],
    ['preprocessor_config.json', 158],
  ] },
  voices: { repo: 'onnx-community/wespeaker-voxceleb-resnet34-LM', revision: '6a61a1833ff2583aabeba044f5c8221f00b67ceb', licence: 'CC-BY-4.0', use: 'telling speakers apart', files: [
    ['config.json', 38],
    ['onnx/model.onnx', 26535549, '3955447b0499dc9e0a4541a895df08b03c69098eba4e56c02b5603e9f7f4fcbb'],
    ['preprocessor_config.json', 371],
  ] },
  stems: { repo: 'timcsy/demucs-web-onnx', revision: '92e33df61cfc9eb820272aaa62d2ef6dcf4d950d', licence: 'MIT', use: 'separating a song', files: [
    ['htdemucs_embedded.onnx', 180534758, 'e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077'],
  ] },
  objects: { repo: 'onnx-community/rfdetr_nano-ONNX', revision: 'eae21cee0687a91bcf9fa071605c48d7705d2d91', licence: 'Apache-2.0', use: 'naming things', files: [
    ['config.json', 3213],
    ['onnx/model_quantized.onnx', 28826010, '2981aa0a57781c0f1a5be171c3fded504c38fe8611326bc5e3d0f8a2e9a57085'],
    ['preprocessor_config.json', 444],
  ] },
  pose: { repo: 'onnx-community/vitpose-base-simple', revision: 'bbebbddd612af2728539103dd5b903a4f5a2da4c', licence: 'Apache-2.0', use: 'body position', files: [
    ['config.json', 1630],
    ['onnx/model_quantized.onnx', 87479939, '688e70371392881176137988f3fec3e0e8da80a24ea5a82f6be3c77254db6df3'],
    ['preprocessor_config.json', 363],
    ['quantize_config.json', 283],
  ] },
  matte: { repo: 'imgly/isnet-general-onnx', revision: '440dea96dd4a3b06bbbf5abec3e26569dd7ec49f', licence: 'MIT', use: 'cutting out', files: [
    ['onnx/model_fp16.onnx', 88152708, '2eb4b5dda7ec41c617e59706e5aafa1f978c9a5f983d2518d9f0ae4d6eb04f20'],
  ] },
  pick: { repo: 'Xenova/slimsam-77-uniform', revision: '5850ab45f587c112167512ffef949107115e26a0', licence: 'Apache-2.0', use: 'finding outlines', files: [
    ['config.json', 379],
    ['onnx/prompt_encoder_mask_decoder.onnx', 16557892, 'f4514391764fbd56e08e119060d874ecd7d52994bfb1968af159e12d4943b5bb'],
    ['onnx/vision_encoder.onnx', 23276014, '9f8433273a6750b587779baa0cf5508111001bf7e7acfcf585d370139fd366d0'],
    ['preprocessor_config.json', 466],
    ['quantize_config.json', 2017],
  ] },
  fill: { repo: 'Carve/LaMa-ONNX', revision: 'c3c0c9e468934d62e79c329e35d82dd09ff8c444', licence: 'Apache-2.0', use: 'removing things', files: [
    ['lama_fp32.onnx', 208044816, '1faef5301d78db7dda502fe59966957ec4b79dd64e16f03ed96913c7a4eb68d6'],
  ] },
  enlarge: { repo: 'CoderViking/realesr-general-x4v3-onnx', revision: 'c6a971706797c7502945a2b4c4274fce4900d4ab', licence: 'BSD-3-Clause', use: 'enlarging', files: [
    ['realesr-general-x4v3.onnx', 4866417, '1940a93ee08283a0a7286183186357b1688fe9fa8ede74604b424586aaddf112'],
  ] },
  glance: { repo: 'Xenova/clip-vit-base-patch32', revision: '6b7c523703ae26e39be4b03774966f8571c7f523', licence: 'MIT', use: 'finding photos', files: [
    ['onnx/vision_model_quantized.onnx', 89117001, '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299'],
  ] },
  phrase: { repo: 'Xenova/clip-vit-base-patch32', revision: '6b7c523703ae26e39be4b03774966f8571c7f523', licence: 'MIT', use: 'finding photos', files: [
    ['onnx/text_model_quantized.onnx', 64504507, '73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a'],
    ['tokenizer.json', 2224119],
    ['tokenizer_config.json', 775],
  ] },
  // The converter of OpenVoice V1 (myshell-ai/OpenVoice, MIT) in the format this engine reads; its layers were compared with the original.
  tone: { repo: 'seasonstudio/openvoice_tone_clone_onnx', revision: 'abb763f5399bed4a70b79f65915259f285b1956b', licence: 'MIT', use: 'reading aloud in your own voice', files: [
    ['tone_clone_model.onnx', 127891564, 'ea01c404712bc208694f79613488212e8cb7ad171c58361c22b645ca8b380197'],
    ['tone_color_extract_model.onnx', 3257992, 'a90ce9048c8ad43ef3ebeb15ea5a1837ffa28669d61d78f749ccc2a648710747'],
  ] },
  depth: { repo: 'onnx-community/depth-anything-v2-small', revision: '4472b7362082ad9968fee890ca0f1e5aca36b93d', licence: 'Apache-2.0', use: 'near and far', files: [
    ['config.json', 38],
    ['onnx/model_fp16.onnx', 49642442, '2df6223f206b5164e21f664ace61dabeb9bb6a49b8b5a3e00510b4807d0f5b04'],
    ['onnx/model_quantized.onnx', 27258801, 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d'],
    ['preprocessor_config.json', 461],
    ['quantize_config.json', 3154],
  ] },
  tablefind: { repo: 'Xenova/table-transformer-detection', revision: '187ac355617c8fee3d69c00d461ecf8eb8a4a5b7', licence: 'MIT (microsoft/table-transformer)', use: 'finding tables', files: [
    ['config.json', 1316],
    ['preprocessor_config.json', 402],
    ['onnx/model_quantized.onnx', 30044711, 'ffb22794497a7092ad949bca248f22ff860fb457e6402986e09f6023b6e91c88'],
  ] },
  tablecells: { repo: 'Xenova/table-transformer-structure-recognition-v1.1-all', revision: '76c3afa174a0f36bafa9438934f57dcdb6e486a5', licence: 'MIT (microsoft/table-transformer)', use: 'reading the structure of a table', files: [
    ['config.json', 76814],
    ['preprocessor_config.json', 376],
    ['onnx/model_quantized.onnx', 30178496, '83841e84bedb3af591a07888cf518333c88055ae0ab7bbd936c9289c5d8da82b'],
  ] },
  layout: { repo: 'docling-project/docling-layout-heron-onnx', revision: '40bde044036bb181c130ddf6c51792187268748f', licence: 'Apache-2.0', use: 'telling apart the parts of a page', files: [
    ['config.json', 878],
    ['preprocessor_config.json', 445],
    ['model.onnx', 171220471, '59c81a3a2923042d85034ffc487f8f47e4854117e879aef89b2b9f728fb4922a'],
  ] },
  formula: { repo: 'breezedeus/pix2text-mfr', revision: 'bea257edb2653f2ae413b084f2ac0e8299d08df0', licence: 'MIT', use: 'writing formulas as LaTeX', files: [
    ['encoder_model.onnx', 87496990, 'bd8d5c322792e9ec45793af5569e9748f82a3d728a9e00213dbfc56c1486f37d'],
    ['decoder_model.onnx', 30114937, 'fd0f92d7a012f3dae41e1ac79421aea0ea888b5a66cb3f9a004e424f82f3daed'],
    ['tokenizer.json', 39161],
    ['tokenizer_config.json', 1181],
    ['preprocessor_config.json', 450],
    ['config.json', 4556],
  ] },
};
