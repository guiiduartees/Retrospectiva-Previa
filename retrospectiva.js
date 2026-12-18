/* ==========================================================================
   Retrospectiva "11 milhões" · navegação tela a tela
   Depende de jQuery e do Carousel do Bootstrap 4, que o site já carrega.

   O Carousel cuida da troca de tela, do gesto de arrastar e das setas.
   Este arquivo acrescenta: barras de progresso, avanço automático, pausa, trilha,
   toque nas laterais, teclado, divisão do texto em palavras/letras e contadores.
   As animações ficam no CSS: aqui só se liga a classe .is-tocando na tela ativa.
   ========================================================================== */
(function ($) {
  'use strict';

  if (!$ || !$.fn.carousel) { return; }

  var POR_LETRA = /retro-s-(letras|maquina|digitar|rajada)/;
  var REDUZIDO = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* Separa o texto em palavras ou letras, mantendo <br>, <span> e <b>.
     Cada pedaço recebe --i (a ordem), que o CSS usa para escalonar a entrada. */
  function dividir(el, porLetra) {
    var i = 0;

    function pedaco(texto) {
      var s = document.createElement('span');
      s.className = 'retro-i';
      s.style.setProperty('--i', i++);
      s.textContent = texto;
      return s;
    }

    (function andar(no) {
      $(no).contents().each(function () {
        if (this.nodeType === 1 && this.tagName !== 'BR') { andar(this); return; }
        if (this.nodeType !== 3) { return; }
        var frag = document.createDocumentFragment();
        $.each(this.nodeValue.split(/([ \t\r\n]+)/), function (_, parte) {
          if (!parte) { return; }
          if (/^[ \t\r\n]+$/.test(parte)) { frag.appendChild(document.createTextNode(' ')); return; }
          var palavra = document.createElement('span');
          palavra.className = 'retro-m';
          if (porLetra) {
            $.each(parte.split(''), function (_, letra) { palavra.appendChild(pedaco(letra)); });
          } else {
            palavra.appendChild(pedaco(parte));
          }
          frag.appendChild(palavra);
        });
        this.parentNode.replaceChild(frag, this);
      });
    })(el);
  }

  function formatar(valor, casas) {
    return valor.toFixed(casas).replace('.', ',');
  }

  function Retro(el) {
    this.el = el;
    this.$el = $(el);
    this.$palco = this.$el.find('.retro-palco');
    this.$slides = this.$palco.find('.retro-slide');
    this.total = this.$slides.length;
    this.atual = Math.max(0, this.$slides.index(this.$slides.filter('.active')));
    this.autoplay = this.$el.attr('data-autoplay') !== 'false' && !REDUZIDO;
    this.camera = this.$el.attr('data-transicao') !== 'lateral';
    this.iniciado = false;
    this.audio = this.$el.find('.retro-audio')[0] || null;
    this.som = false;
    this.pausado = false;
    this.pausas = {};
    this.timers = [];
    this.toque = { x: 0, y: 0, timer: null, segurou: false };

    this.montar();
    this.ligar();
    this.observar();
  }

  Retro.prototype.montar = function () {
    var $progresso = this.$el.find('.retro-progresso');

    this.$slides.each(function (i) {
      var dur = (parseFloat(this.getAttribute('data-duracao')) || 7) + 's';
      this.style.setProperty('--retro-dur', dur);
      var $item = $('<button type="button" class="retro-progresso-item" tabindex="-1"><span class="retro-progresso-trilho"><span class="retro-progresso-barra"></span></span></button>');
      $item.attr('data-retro-ir', i)[0].style.setProperty('--retro-dur', dur);
      $progresso.append($item);
    });
    this.$itens = $progresso.children();

    this.$el.find('[class*="retro-s-"]').each(function () {
      dividir(this, POR_LETRA.test(this.className));
    });

    this.$palco.carousel({ interval: false, wrap: false, keyboard: false, pause: false, touch: true });
    this.$el.toggleClass('is-autoplay', this.autoplay).addClass('is-pronto');
    this.marcar(this.atual);
    if (!this.autoplay) { this.$el.find('[data-retro="pausa"]').addClass('d-none'); }
    if (!this.audio || !this.audio.play) { this.$el.find('[data-retro="som"]').addClass('d-none'); }
  };

  /* Estado visual dos controles para a tela i (sem disparar animações) */
  Retro.prototype.marcar = function (i) {
    var $slide = this.$slides.eq(i);
    this.$itens.removeClass('is-ativo').each(function (n) { $(this).toggleClass('is-visto', n < i); });
    this.$el.toggleClass('is-claro', $slide.attr('data-tema') === 'claro');
    this.$palco.find('.carousel-control-prev').toggleClass('disabled', i === 0).attr('aria-disabled', i === 0);
    this.$palco.find('.carousel-control-next').toggleClass('disabled', i === this.total - 1).attr('aria-disabled', i === this.total - 1);
    // adianta o carregamento das imagens das duas próximas telas
    // e já decodifica, para a troca não engasgar no primeiro quadro
    this.$slides.slice(i + 1, i + 3).find('img[loading="lazy"]').attr('loading', 'eager').each(function () {
      if (this.decode) { this.decode().catch($.noop); }
    });
  };

  /* Dispara as animações da tela i e reinicia a barra de progresso dela */
  Retro.prototype.tocar = function (i) {
    var $slide = this.$slides.eq(i);
    this.atual = i;
    this.iniciado = true;
    this.limpar();
    this.marcar(i);

    $slide.removeClass('is-tocando');
    void $slide[0].offsetWidth;          // força o reinício das animações CSS
    $slide.addClass('is-tocando');
    this.$itens.eq(i).addClass('is-ativo');
    this.contar($slide);
  };

  /* Contadores: <span data-retro-contar="97.1" data-retro-casas="1">. O atraso vem do --d do elemento. */
  Retro.prototype.contar = function ($slide) {
    var self = this;
    $slide.find('[data-retro-contar]').each(function () {
      var $n = $(this);
      var ate = parseFloat($n.attr('data-retro-contar')) || 0;
      var casas = parseInt($n.attr('data-retro-casas'), 10) || 0;
      if (REDUZIDO) { $n.text(formatar(ate, casas)); return; }
      var atraso = (parseFloat(window.getComputedStyle(this).getPropertyValue('--d')) || 0) * 1000;
      $n.text(formatar(0, casas));
      self.timers.push(window.setTimeout(function () {
        $({ v: 0 }).animate({ v: ate }, {
          duration: 1500,
          easing: 'swing',
          step: function (v) { $n.text(formatar(v, casas)); },
          complete: function () { $n.text(formatar(ate, casas)); }
        });
      }, atraso));
    });
  };

  Retro.prototype.limpar = function () {
    $.each(this.timers, function (_, t) { window.clearTimeout(t); });
    this.timers = [];
  };

  /* Percurso da câmera entre telas vizinhas, medido no vídeo. Cada linha vale para a troca
     entre a tela n e a n + 1: onde a seguinte aparece vista da atual (x, y), onde a atual
     aparece vista da seguinte (x, y) e o giro da câmera em graus. Unidade: a do quadro. */
  var CAMERA = [
    [974, 338, -943, -449, 6],
    [996, -129, -990, 241, -6],
    [56, 1578, -200, -1544, -5],
    [-953, 257, 968, -180, 5],
    [-987, 109, 977, -56, 4],
    [-192, 1667, 70, -1685, -4],
    [986, 116, -996, -73, -3],
    [966, -176, -986, 116, 3],
    [60, 1801, 20, -1811, 3],
    [-995, 56, 977, -116, -3],
    [-985, -58, 976, -1, -4],
    [170, 1632, -65, -1613, 4],
    [907, 230, -925, -232, 0]
  ];
  var LATERAL = [1080, 0, -1080, 0, 0];

  /* Aponta a transição do carrossel para o caminho entre as telas "de" e "para" */
  Retro.prototype.mirar = function (de, para) {
    var vizinhas = Math.abs(de - para) === 1 && this.total === CAMERA.length + 1;
    var c = (this.camera && vizinhas && CAMERA[Math.min(de, para)]) || LATERAL;
    var estilo = this.$palco[0].style;
    estilo.setProperty('--retro-ax', c[0]);
    estilo.setProperty('--retro-ay', c[1]);
    estilo.setProperty('--retro-bx', c[2]);
    estilo.setProperty('--retro-by', c[3]);
    estilo.setProperty('--retro-dr', c[4] + 'deg');
  };

  Retro.prototype.ir = function (destino) {
    if (!this.iniciado) { this.tocar(this.atual); }
    if (destino === 'next' && this.atual >= this.total - 1) { return; }
    if (destino === 'prev' && this.atual <= 0) { return; }
    this.$palco.carousel(destino);
  };

  Retro.prototype.pausar = function (motivo, ligado) {
    this.pausas[motivo] = !!ligado;
    var pausado = false;
    $.each(this.pausas, function (_, v) { pausado = pausado || v; });
    this.$el.toggleClass('is-pausado', pausado);
    this.$el.toggleClass('is-segurando', !!this.pausas.toque);   // tela limpa enquanto o dedo segura
    this.pausado = pausado;
    this.afinar();

    var usuario = !!this.pausas.usuario;
    var $botao = this.$el.find('[data-retro="pausa"]');
    $botao.attr({ 'aria-pressed': usuario, 'aria-label': usuario ? 'Continuar a retrospectiva' : 'Pausar a retrospectiva' });
    $botao.find('.retro-icone-pausa').toggleClass('d-none', usuario);
    $botao.find('.retro-icone-tocar').toggleClass('d-none', !usuario);
  };

  /* Trilha: começa desligada, porque os navegadores só liberam áudio depois de um toque.
     Quem liga é o botão de som; a partir daí ela acompanha as pausas da retrospectiva. */
  Retro.prototype.sonorizar = function (ligado) {
    if (!this.audio) { return; }
    this.som = !!ligado;
    var $botao = this.$el.find('[data-retro="som"]');
    $botao.attr({ 'aria-pressed': this.som, 'aria-label': this.som ? 'Desativar o som' : 'Ativar o som' });
    $botao.find('.retro-icone-mudo').toggleClass('d-none', this.som);
    $botao.find('.retro-icone-som').toggleClass('d-none', !this.som);
    this.afinar();
  };

  /* Toca ou silencia conforme o estado atual, com uma rampa curta de volume
     (no iOS o volume não é controlável por script: ali a troca é seca). */
  Retro.prototype.afinar = function () {
    var self = this;
    var audio = this.audio;
    if (!audio) { return; }

    if (this.som && !this.pausado) {
      if (audio.paused) {
        audio.volume = 0;
        var promessa = audio.play();
        if (promessa && promessa.catch) {
          // AbortError = um pause() chegou antes de o áudio começar; qualquer outro erro = o navegador recusou
          promessa.catch(function (erro) { if (!erro || erro.name !== 'AbortError') { self.sonorizar(false); } });
        }
      }
      this.rampa(1, 400);
    } else if (!audio.paused) {
      // com a aba oculta o navegador atrasa os temporizadores: ali a pausa é imediata
      if (document.hidden) { this.rampa(0, 0); audio.pause(); }
      else { this.rampa(0, 250, function () { audio.pause(); }); }
    }
  };

  /* Leva o volume até o alvo em ms milissegundos. Usa relógio e não quadros de animação,
     para terminar no tempo certo mesmo com a página em segundo plano. */
  Retro.prototype.rampa = function (alvo, ms, fim) {
    var self = this;
    var audio = this.audio;
    var de = audio.volume;
    var inicio = Date.now();
    window.clearInterval(this.rampaTimer);
    if (!ms) { audio.volume = alvo; return; }
    this.rampaTimer = window.setInterval(function () {
      var p = Math.min(1, (Date.now() - inicio) / ms);
      audio.volume = Math.min(1, Math.max(0, de + (alvo - de) * p));
      if (p === 1) {
        window.clearInterval(self.rampaTimer);
        if (fim) { fim(); }
      }
    }, 40);
  };

  Retro.prototype.ligar = function () {
    var self = this;
    var INTERATIVO = 'a, button, input, select, textarea, label, [data-retro]';

    // troca de tela (setas, arrastar, toque, teclado ou avanço automático)
    this.$palco.on('slide.bs.carousel', function (e) {
      self.mirar(e.from, e.to);
      self.tocar(self.$slides.index(e.relatedTarget));
    }).on('slid.bs.carousel', function () {
      self.$slides.not('.active').removeClass('is-tocando');
    });

    // fim da barra de progresso = avança sozinho
    this.$el.on('animationend', '.retro-progresso-barra', function (e) {
      if (e.originalEvent.animationName === 'retro-progresso' && self.autoplay) { self.ir('next'); }
    });

    this.$el.on('click', '[data-retro-ir]', function (e) {
      e.stopPropagation();
      self.ir(parseInt(this.getAttribute('data-retro-ir'), 10));
    });
    this.$el.on('click', '[data-retro="pausa"]', function () {
      self.pausar('usuario', !self.pausas.usuario);
    });
    this.$el.on('click', '[data-retro="som"]', function () {
      self.sonorizar(!self.som);
    });
    if (this.audio) {
      // arquivo fora do ar ou formato não suportado: desliga e esconde o botão
      $(this.audio).on('error', function () {
        self.sonorizar(false);
        self.$el.find('[data-retro="som"]').addClass('d-none');
      });
    }
    this.$el.on('click', '[data-retro="reiniciar"]', function () {
      if (self.audio && self.som) { self.audio.currentTime = 0; }
      self.pausar('usuario', false);
      self.ir(0);
    });

    // toque nas laterais: terço esquerdo volta, o restante avança. Segurar pausa.
    this.$palco.on('pointerdown', function (e) {
      if ($(e.target).closest(INTERATIVO).length) { return; }
      var t = self.toque;
      t.x = e.clientX; t.y = e.clientY; t.segurou = false;
      window.clearTimeout(t.timer);
      t.timer = window.setTimeout(function () { t.segurou = true; self.pausar('toque', true); }, 250);
    }).on('pointerup pointercancel pointerleave', function () {
      window.clearTimeout(self.toque.timer);
      self.pausar('toque', false);
    }).on('click', function (e) {
      var t = self.toque;
      if ($(e.target).closest(INTERATIVO).length) { return; }
      if (t.segurou) { t.segurou = false; return; }
      if (Math.abs(e.clientX - t.x) > 12 || Math.abs(e.clientY - t.y) > 12) { return; }   // foi arrasto
      var caixa = self.el.getBoundingClientRect();
      self.ir((e.clientX - caixa.left) / caixa.width < 0.3 ? 'prev' : 'next');
    }).on('contextmenu', function (e) {
      if (self.toque.segurou) { e.preventDefault(); }
    });

    // teclado: setas trocam de tela, espaço pausa, M liga e desliga o som
    this.$el.on('keydown', function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey) { return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); self.ir('next'); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); self.ir('prev'); }
      else if (e.key === 'Home') { e.preventDefault(); self.ir(0); }
      else if (e.key === 'End') { e.preventDefault(); self.ir(self.total - 1); }
      else if (e.key === 'm' || e.key === 'M') { self.sonorizar(!self.som); }
      else if ((e.key === ' ' || e.key === 'Spacebar') && !$(e.target).closest(INTERATIVO).length && self.autoplay) {
        e.preventDefault();
        self.pausar('usuario', !self.pausas.usuario);
      }
    });

    // quem chega pelo teclado encontra a retrospectiva pausada e avança no próprio ritmo
    this.$el.on('focusin', function (e) {
      var visivel = false;
      try { visivel = e.target.matches(':focus-visible'); } catch (erro) { /* navegador sem :focus-visible */ }
      if (visivel && self.autoplay && !self.focou) { self.focou = true; self.pausar('usuario', true); }
    });

    $(document).on('visibilitychange', function () { self.pausar('aba', document.hidden); });
  };

  /* Só começa (e só continua) enquanto a seção está na tela */
  Retro.prototype.observar = function () {
    var self = this;
    function visivel(sim) {
      self.pausar('fora', !sim);
      if (sim && !self.iniciado) { self.tocar(self.atual); }
    }
    if (!('IntersectionObserver' in window)) { visivel(true); return; }
    new IntersectionObserver(function (entradas) {
      visivel(entradas[entradas.length - 1].intersectionRatio >= 0.5);
    }, { threshold: [0, 0.5, 1] }).observe(this.el);
  };

  function iniciar() {
    $('.retro').each(function () {
      if (!$.data(this, 'retro')) { $.data(this, 'retro', new Retro(this)); }
    });
  }

  $(iniciar);
  // Liferay: reinicia quando a navegação troca o conteúdo sem recarregar a página,
  // e cala a trilha ao sair (um <audio> removido da página continuaria tocando)
  if (window.Liferay && window.Liferay.on) {
    window.Liferay.on('endNavigate', iniciar);
    window.Liferay.on('beforeNavigate', function () {
      $('.retro-audio').each(function () { this.pause(); });
    });
  }
})(window.jQuery);
