(() => {
  const canvas = document.getElementById("flower-garden");
  if (canvas) {
    const context = canvas.getContext("2d");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const colors = ["#c87983", "#d99a91", "#d5ab70", "#b98191", "#e0b0a1"];
    let width = 0;
    let height = 0;
    let frame = 0;

    const flowers = Array.from({ length: 11 }, (_, index) => ({
      x: 0.07 + (index / 10) * 0.86,
      y: 0.27 + ((index * 37) % 46) / 100,
      size: 12 + ((index * 13) % 15),
      petals: 5 + (index % 3),
      phase: index * 0.81,
      color: colors[index % colors.length]
    }));

    function drawLeaf(x, y, angle, scale) {
      context.save();
      context.translate(x, y);
      context.rotate(angle);
      context.scale(scale, scale);
      context.beginPath();
      context.moveTo(0, 0);
      context.bezierCurveTo(10, -10, 21, -8, 24, 0);
      context.bezierCurveTo(17, 7, 7, 6, 0, 0);
      context.fill();
      context.restore();
    }

    function drawFlower(flower, time) {
      const sway = reducedMotion.matches ? 0 : Math.sin(time * 0.0007 + flower.phase) * 0.09;
      const x = width * flower.x;
      const bloomY = height * flower.y;
      const baseY = height * 1.04;
      const stemX = x + Math.sin(flower.phase) * 21;
      const controlX = (x + stemX) / 2 + sway * height;

      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = "rgba(102, 130, 102, .8)";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(stemX, baseY);
      context.quadraticCurveTo(controlX, height * 0.72, x + sway * height, bloomY + flower.size);
      context.stroke();

      context.fillStyle = "rgba(115, 145, 111, .77)";
      drawLeaf(stemX + (x - stemX) * 0.42, height * 0.83, -0.55, 0.72);
      drawLeaf(stemX + (x - stemX) * 0.69, height * 0.66, 2.8, 0.65);

      context.save();
      context.translate(x + sway * height, bloomY);
      context.rotate(sway * 0.8);
      for (let petal = 0; petal < flower.petals; petal += 1) {
        context.save();
        context.rotate((Math.PI * 2 * petal) / flower.petals);
        context.beginPath();
        context.moveTo(0, 0);
        context.bezierCurveTo(-flower.size * 0.82, -flower.size * 0.53, -flower.size * 0.76, -flower.size * 1.5, 0, -flower.size * 1.65);
        context.bezierCurveTo(flower.size * 0.76, -flower.size * 1.5, flower.size * 0.82, -flower.size * 0.53, 0, 0);
        context.fillStyle = flower.color;
        context.globalAlpha = 0.77;
        context.fill();
        context.restore();
      }
      context.globalAlpha = 1;
      context.beginPath();
      context.arc(0, 0, flower.size * 0.28, 0, Math.PI * 2);
      context.fillStyle = "#e7c982";
      context.fill();
      context.restore();
    }

    function draw(time) {
      context.clearRect(0, 0, width, height);
      flowers
        .slice()
        .sort((first, second) => first.y - second.y)
        .forEach((flower) => drawFlower(flower, time));

      if (!reducedMotion.matches) {
        frame = window.requestAnimationFrame(draw);
      }
    }

    function resizeGarden() {
      const bounds = canvas.getBoundingClientRect();
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      width = bounds.width;
      height = bounds.height;
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      window.cancelAnimationFrame(frame);
      draw(0);
    }

    new ResizeObserver(resizeGarden).observe(canvas);
    reducedMotion.addEventListener("change", resizeGarden);
  }

})();
