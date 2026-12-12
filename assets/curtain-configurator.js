if (!customElements.get('curtain-configurator')) {
  customElements.define(
    'curtain-configurator',
    class CurtainConfigurator extends HTMLElement {
      connectedCallback() {
        // Pricing tiers from the Curtain Pricing Tier metaobjects (prices in cents).
        this.tiers = JSON.parse(this.querySelector('[data-curtain-tiers]').textContent);
        // The product's real Shopify variants (id, option values, price in cents, image).
        this.variants = JSON.parse(this.querySelector('[data-curtain-variants]').textContent);
        this.variant = this.variants.find((variant) => variant.id === Number(this.dataset.variantId));

        this.form = this.querySelector('form');
        this.widthInput = this.form.querySelector('[name="width"]');
        this.dropInputs = Array.from(this.form.querySelectorAll('[name="drop"]'));
        this.swatchInputs = Array.from(this.form.querySelectorAll('[data-option-position]'));
        this.selectedValue = this.querySelector('[data-selected-value]');
        this.mediaContainer = document.getElementById(this.dataset.mediaContainer);
        this.widthMessage = this.querySelector('[data-width-message]');
        this.priceElement = this.querySelector('[data-price]');
        this.cartError = this.querySelector('[data-cart-error]');
        this.submitButton = this.form.querySelector('[type="submit"]');
        this.buttonLabel = this.querySelector('[data-button-label]');
        this.spinner = this.querySelector('.loading__spinner');

        this.minWidth = Number(this.widthInput.min);
        this.maxWidth = Number(this.widthInput.max);

        // Only show the width error once the customer has finished typing (change/blur),
        // so typing "3" on the way to "300" doesn't flash an error.
        this.showWidthError = false;

        this.widthInput.addEventListener('input', () => this.update());
        this.widthInput.addEventListener('change', () => {
          this.showWidthError = this.widthInput.value.trim() !== '';
          this.update();
        });
        this.dropInputs.forEach((input) => input.addEventListener('change', () => this.update()));
        this.swatchInputs.forEach((input) => input.addEventListener('change', () => this.onSwatchChange(input)));
        this.form.addEventListener('submit', (event) => this.onSubmit(event));

        this.update();
      }

      // A swatch picks a value for one product option; find the real variant with that combination.
      onSwatchChange(input) {
        const options = [...this.variant.options];
        options[Number(input.dataset.optionPosition) - 1] = input.value;

        const variant = this.variants.find((variant) =>
          variant.options.every((value, index) => value === options[index])
        );
        if (!variant) return;

        this.variant = variant;
        if (this.selectedValue) this.selectedValue.textContent = input.value;
        this.showVariantMedia(variant.mediaId);

        const url = new URL(window.location.href);
        url.searchParams.set('variant', variant.id);
        window.history.replaceState({}, '', url.toString());

        this.update();
      }

      // Shows the variant's image in the first media slot by swapping the two images' sources.
      // The slots themselves never move or resize, so there is no layout shift.
      showVariantMedia(mediaId) {
        if (!mediaId || !this.mediaContainer) return;

        const slots = Array.from(this.mediaContainer.querySelectorAll('[data-media-id]'));
        const first = slots[0];
        const target = slots.find((slot) => slot.dataset.mediaId === String(mediaId));

        if (target && target !== first) {
          const firstImage = first.querySelector('img');
          const targetImage = target.querySelector('img');
          ['src', 'srcset', 'alt'].forEach((attribute) => {
            const firstValue = firstImage.getAttribute(attribute) ?? '';
            firstImage.setAttribute(attribute, targetImage.getAttribute(attribute) ?? '');
            targetImage.setAttribute(attribute, firstValue);
          });
          [first.dataset.mediaId, target.dataset.mediaId] = [target.dataset.mediaId, first.dataset.mediaId];
        }

        this.mediaContainer.scrollTo({ left: 0, behavior: 'smooth' });
      }

      // Returns the current configuration, or { error } when the width is not valid.
      getConfiguration() {
        const value = this.widthInput.value.trim();
        const width = Number(value);

        if (value === '') return { error: 'empty' };
        if (!Number.isInteger(width)) return { error: 'Enter the width in whole centimetres.' };
        if (width < this.minWidth || width > this.maxWidth) {
          return { error: `Width must be between ${this.minWidth} and ${this.maxWidth} cm.` };
        }

        const tier = this.tiers.find((tier) => width >= tier.minWidth && width <= tier.maxWidth);
        if (!tier) return { error: 'No price is available for this width.' };

        // Drop options are listed shortest first: the first is step 0, the next step 1, and so on.
        const dropStep = this.dropInputs.findIndex((input) => input.checked);
        const drop = Number(this.dropInputs[dropStep].value);
        const price = tier.basePrice + tier.pricePerDropTier * dropStep;

        return { width, drop, panels: tier.panels, price };
      }

      update() {
        const configuration = this.getConfiguration();
        const isValid = !configuration.error;
        const showError = !isValid && configuration.error !== 'empty' && this.showWidthError;

        this.widthMessage.textContent = showError ? configuration.error : this.widthMessage.dataset.hint;
        this.widthMessage.classList.toggle('curtain-configurator__message--error', showError);
        this.widthInput.setAttribute('aria-invalid', String(showError));

        const isAvailable = Boolean(this.variant && this.variant.available);

        if (isValid) {
          // Calculated made-to-measure price (Width + Drop → Curtain Pricing Tier).
          const price = this.formatMoney(configuration.price);
          this.priceElement.textContent = price;
          this.buttonLabel.textContent = isAvailable ? `Add to cart · ${price}` : 'Sold out';
        } else {
          // No valid size yet: show the selected Shopify variant's own price.
          this.priceElement.textContent = this.variant ? this.formatMoney(this.variant.price) : '';
          this.buttonLabel.textContent = configuration.error === 'empty' ? 'Enter your width' : 'Enter a valid width';
        }

        this.submitButton.disabled = !isValid || !isAvailable;
        return configuration;
      }

      // Formats cents with the shop's money format, the same way Liquid's `money` filter does.
      formatMoney(cents) {
        const format = this.dataset.moneyFormat || '${{amount}}';
        const withDelimiters = (decimals, thousands, decimal) => {
          const [whole, fraction] = (cents / 100).toFixed(decimals).split('.');
          const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
          return fraction ? `${grouped}${decimal}${fraction}` : grouped;
        };

        return format.replace(/\{\{\s*(\w+)\s*\}\}/, (_, placeholder) => {
          switch (placeholder) {
            case 'amount_no_decimals':
              return withDelimiters(0, ',', '.');
            case 'amount_with_comma_separator':
              return withDelimiters(2, '.', ',');
            case 'amount_no_decimals_with_comma_separator':
              return withDelimiters(0, '.', ',');
            case 'amount_with_apostrophe_separator':
              return withDelimiters(2, "'", '.');
            case 'amount_no_decimals_with_space_separator':
              return withDelimiters(0, ' ', ',');
            case 'amount_with_space_separator':
              return withDelimiters(2, ' ', ',');
            default:
              return withDelimiters(2, ',', '.');
          }
        });
      }

      async onSubmit(event) {
        event.preventDefault();
        if (this.submitButton.classList.contains('loading')) return;
        this.showWidthError = true;

        const configuration = this.update();
        if (configuration.error) {
          this.widthInput.focus();
          return;
        }
        if (!this.variant || !this.variant.available) return;

        const body = {
          id: this.variant.id,
          quantity: 1,
          properties: {
            Width: `${configuration.width}cm`,
            Drop: `${configuration.drop}cm`,
            _fabric_panels: String(configuration.panels),
          },
        };

        // Ask /cart/add.js to also return the cart drawer/notification sections (Section Rendering API).
        const cart = document.querySelector('cart-drawer') || document.querySelector('cart-notification');
        if (cart) {
          body.sections = cart
            .getSectionsToRender()
            .map((section) => section.id)
            .join(',');
          body.sections_url = window.location.pathname;
          cart.setActiveElement(document.activeElement);
        }

        this.setLoading(true);
        this.cartError.textContent = '';

        try {
          const response = await fetch(`${window.routes.cart_add_url}.js`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(body),
          });
          const data = await response.json();

          if (!response.ok) {
            this.cartError.textContent = data.description || data.message || 'Could not add to cart.';
            return;
          }

          if (!cart) {
            window.location = window.routes.cart_url;
            return;
          }

          // Same as Dawn's product form: the drawer is no longer empty once something is added.
          cart.classList.remove('is-empty');
          cart.renderContents(data);
          if (typeof publish === 'function') {
            publish(PUB_SUB_EVENTS.cartUpdate, { source: 'curtain-configurator', cartData: data });
          }
        } catch (error) {
          console.error(error);
          this.cartError.textContent = 'Could not add to cart. Please try again.';
        } finally {
          this.setLoading(false);
        }
      }

      setLoading(isLoading) {
        this.submitButton.classList.toggle('loading', isLoading);
        this.submitButton.setAttribute('aria-disabled', String(isLoading));
        this.spinner.classList.toggle('hidden', !isLoading);
      }
    }
  );
}
