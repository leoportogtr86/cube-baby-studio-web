# Avisos de terceiros

O codec e os modelos em `Packages/CubeProtocol` e suas fixtures/testes foram
adaptados das informações e algoritmos do [CubeControl](https://github.com/MrGariZack/cubecontrol),
revisão `5dc17c7e4edb48a027c1bbfbeb994cb0e4564d97`. Arquivos e proveniência estão em
`docs/RESEARCH.md`. Este aviso não define a licença do código original do projeto.

```text
MIT License

Copyright (c) ToneHub / CubeControl contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Not affiliated with M-VAVE, Cuvave, Valeton, or CubeSuite.
Use with a physical CUBE Baby pedal is at your own risk.

```


## Fontes da interface web

Instrument Serif, DM Sans e Caveat são distribuídas sob SIL Open Font License 1.1.
Os arquivos de licença completos acompanham o build em:

- `assets/fonts/InstrumentSerif-OFL.txt`
- `assets/fonts/DMSans-OFL.txt`
- `assets/fonts/Caveat-OFL.txt`

Fontes originais, sem alteração, do repositório `https://github.com/google/fonts`,
commit `5026800714d07231937d92eb4cceabf06e05d74e`. URLs, caminhos e SHA-256 estão
em `assets/fonts/SOURCES.json`. A licença das fontes não define a licença do app.

## NAM no navegador

Runtime de áudio `neural-amp-modeler-wasm@3.3.0`, TONE3000, MIT, revisão
`c907574c20216c33892142809f854f75f746ee23`. Foram incorporados somente os arquivos
engine (JS, AudioWorklet, WASM e source map), sem o player React. Arquivos originais
sem alteração. Avisos completos estão em `assets/nam/licenses/`.

O binário inclui NeuralAmpModelerCore (MIT, Steven Atkinson), AudioDSPTools (MIT),
Eigen (MPL 2.0 e avisos BSD), nlohmann/json (MIT) e glue de Emscripten (MIT/NCSA).
Licenças completas acompanham o build. Revisões, hashes e URLs de fontes exatas
estão em `assets/nam/SOURCES.json`. Código-fonte do Eigen correspondente está em
https://gitlab.com/libeigen/eigen/-/tree/bc3b39870ecb690a623a3f49149a358b95c5781d .
A licença do Studio permanece a definir pelo proprietário.

Nenhum modelo treinado ou timbre de terceiros é distribuído no app. O usuário
seleciona seu próprio arquivo .nam. O processamento acontece no navegador e o
modelo não é transmitido à Cube Baby.
