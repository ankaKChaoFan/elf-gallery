**このギャラリーはAI（OpenAI Codex）で制作しました。**

# elf-gallery

[作品一覧を開く](https://ankakchaofan.github.io/elf-gallery/)

WebGL 2 で動く立体風景のギャラリーです。「潮の参道」と「暖炉の薪」をブラウザで鑑賞できます。ELF-MN1 に接続すると、見る位置に合わせて左右の映像が変わります。

## 起動

`web/` を静的サーバーで配信します。Python 3 を使う場合は、次のコマンドを実行して [作品一覧](http://localhost:8000/) を開きます。

```sh
python3 -m http.server 8000 --directory web
```

## 操作

画面をタップするかマウスを動かすと、左上に作品一覧と設定のボタンが現れます。`P` でも設定を開閉できます。

| 操作 | 潮の参道・暖炉の薪 |
| --- | --- |
| ドラッグ / ホイール | 視点を回す / 距離を変える |
| ダブルクリック | 最初の視点に戻る |
| `A` | 自動カメラのオン・オフ |
| スペース | 一時停止・再開 |

## ELF-MN1 で見る

Web Serial 対応ブラウザで HTTPS または localhost から作品を開きます。`C` を押して本体のポートを 2 つ選び、`F` で本体に表示します。画面を自動選択できない場合は、ウィンドウを本体の画面に移して `M` を押します。

全作品に共通の立体感は「Ripple」の設定で調整します。各風景では `↑` `↓` で奥行きを調整し、`D` で基準値と見比べられます。

## 開発

サーバーを起動したまま、別のターミナルでブラウザテストを実行します。Node.js と npm が必要です。

```sh
npm ci
npx playwright-core install chromium
npm test
```

[描画の計測](http://localhost:8000/measure.html) では、作品ごとにフレームレートとフレーム間隔を確認できます。

モデルを作り直すには、Blender 4.5 で対象のスクリプトを実行します。`web/scenes/` の対応するモデルとテクスチャを上書きします。

```sh
blender -b --factory-startup --python-exit-code 1 -P models/hearth/build.py
```

潮の参道は `models/shrine/layout.py`、鳥居・石灯籠・石段は `models/shrine/` 内の各ディレクトリにある `build.py` で生成します。
